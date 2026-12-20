import { welcome } from '../notifications/events';
import { CognitoLoginDto } from './dto/cognito-login.dto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { PrismaService } from '../prisma/prisma.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async signup(dto: SignupDto) {
    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) throw new ConflictException('Email is already registered');

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const role = dto.role ?? 'CUSTOMER';
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          fullName: dto.fullName.trim(),
          phoneNumber: dto.phoneNumber?.trim() || null,
          passwordHash,
          role,
        },
      });
      if (role === 'TAILOR') {
        await tx.tailor.create({
          data: {
            userId: created.id,
            shopName: dto.shopName?.trim() || `${dto.fullName.trim()}'s Studio`,
            categories: dto.categories ?? [],
            audiences: dto.audiences ?? [],
            experienceYears: dto.experience ?? null,
            specialization: dto.specialization?.trim() || null,
            startingPrice: 0,
            acceptingOrders: true,
          },
        });
      }
      await welcome(tx, created);
      return created;
    });
    const accessToken = await this.issueApiToken(user);
    return { message: 'User registered successfully', accessToken, user: this.safeUser(user) };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    if (!user?.passwordHash || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Older tailor accounts may predate automatic business-profile creation.
    // Ensure the first authenticated dashboard visit always has a profile row
    // so it can prompt for and save the shop's GPS coordinates.
    if (user.role === 'TAILOR') {
      const defaultShopName = `${user.fullName?.trim() || user.email.split('@')[0]}'s Studio`;
      await this.prisma.tailor.upsert({
        where: { userId: user.id },
        create: { userId: user.id, shopName: defaultShopName, categories: [], audiences: [] },
        update: {},
      });
    }

    return {
      message: 'Login successful',
      accessToken: await this.issueApiToken(user),
      user: this.safeUser(user),
    };
  }

  async loginWithCognito(dto: CognitoLoginDto) {
    const { idToken, role, intent } = dto;
    const registering = intent === 'REGISTER' || intent === 'PREVIEW';
    if (registering && !role) throw new BadRequestException('Select a registration type.');
    const userPoolId = process.env.COGNITO_USER_POOL_ID;
    const clientId = process.env.COGNITO_APP_CLIENT_ID;
    if (!userPoolId || !clientId) {
      throw new ServiceUnavailableException('Cognito login is not configured on the API');
    }

    let claims: Record<string, unknown>;
    try {
      const verifier = CognitoJwtVerifier.create({
        userPoolId,
        tokenUse: 'id',
        clientId,
      });
      claims = (await verifier.verify(idToken)) as unknown as Record<string, unknown>;
    } catch {
      this.logger.warn('Cognito ID token verification failed');
      throw new UnauthorizedException(
        'Google authentication could not be verified. Confirm the mobile app and API use the same Cognito User Pool and public app-client ID, then try signing in again.',
      );
    }

    const sub = typeof claims.sub === 'string' ? claims.sub : '';
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    const fullName = typeof claims.name === 'string' ? claims.name.trim() : undefined;
    if (!sub || !email || !verified) {
      throw new UnauthorizedException('Cognito must provide a verified email address');
    }

    // Reverify at submission. A preview never creates or links a local account.
    try {
      return await this.prisma.$transaction(async (tx) => {
        const linked = await tx.user.findUnique({ where: { cognitoSub: sub } });
        const byEmail = await tx.user.findUnique({ where: { email } });
        if (
          (linked && byEmail && linked.id !== byEmail.id) ||
          (byEmail?.cognitoSub && byEmail.cognitoSub !== sub)
        )
          throw new ConflictException('This email is linked to another identity.');
        const existing = linked ?? byEmail;
        if (existing && (registering || (!intent && role === 'TAILOR' && existing.role !== 'TAILOR'))) {
          throw new ConflictException(
            existing.role !== role
              ? 'This Google account already has a different account type. Sign in to the existing account or register with another Google account.'
              : 'This account already exists. Use Sign in with Google.',
          );
        }
        if (intent === 'PREVIEW') return { email, fullName: fullName || '' };
        if (!existing && (intent === 'LOGIN' || !role))
          throw new ConflictException('Choose Create an account and select your account type first.');
        const name = fullName || dto.fullName?.trim();
        if (!existing && intent === 'REGISTER' && (!name || !dto.phoneNumber))
          throw new BadRequestException('Provide your name and phone number.');
        if (
          !existing &&
          role === 'TAILOR' &&
          (!name ||
            !dto.phoneNumber ||
            !dto.shopName?.trim() ||
            !dto.specialization?.trim() ||
            dto.experience == null)
        )
          throw new BadRequestException(
            'Complete Google shop registration with a name, phone, shop, experience and specialization.',
          );
        let user = existing;
        if (!user) {
          if (!role) throw new BadRequestException('Select an account type.');
          user = await tx.user.create({
            data: {
              email,
              cognitoSub: sub,
              role,
              fullName: name || null,
              phoneNumber: dto.phoneNumber,
              passwordHash: null,
            },
          });
        } else if (!linked || (!user.fullName && fullName)) {
          // Never overwrite another link during concurrent first sign-ins.
          const result = await tx.user.updateMany({
            where: { id: user.id, role: user.role, cognitoSub: user.cognitoSub, email: user.email },
            data: { cognitoSub: sub, ...(!user.fullName && fullName ? { fullName } : {}) },
          });
          if (!result.count) throw new ConflictException('Account changed. Sign in again.');
          user = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
        }
        if (user.role === 'TAILOR') {
          await tx.tailor.upsert({
            where: { userId: user.id },
            update: {},
            create: {
              userId: user.id,
              categories: existing ? [] : (dto.categories ?? []),
              audiences: existing ? [] : (dto.audiences ?? []),
              shopName: existing
                ? (user.fullName || user.email.split('@')[0]) + "'s Studio"
                : dto.shopName!.trim(),
              ...(!existing
                ? { experienceYears: dto.experience, specialization: dto.specialization!.trim() }
                : {}),
            },
          });
        }
        if (!existing) await welcome(tx, user);
        return {
          message: 'Google sign-in successful',
          accessToken: await this.issueApiToken(user),
          user: this.safeUser(user),
        };
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002')
        throw new ConflictException('Account details are already registered. Try signing in.');
      throw error;
    }
  }

  private issueApiToken(user: { id: number; email: string; role: string }) {
    return this.jwtService.signAsync({ sub: user.id, email: user.email, role: user.role });
  }

  private safeUser(user: {
    id: number;
    fullName?: string | null;
    email: string;
    phoneNumber?: string | null;
    role: string;
  }) {
    return {
      id: user.id,
      fullName: user.fullName ?? null,
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      role: user.role,
    };
  }
}
