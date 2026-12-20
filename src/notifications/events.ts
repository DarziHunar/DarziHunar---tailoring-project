import type { Prisma } from '../generated/prisma/client';
export async function operations(
  tx: Prisma.TransactionClient,
  type: string,
  title: string,
  body: string,
  orderId?: number,
) {
  const admins = await tx.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  if (admins.length)
    await tx.notification.createMany({
      data: admins.map(({ id }) => ({
        userId: id,
        type: 'ADMIN_' + type,
        title,
        body,
        ...(orderId ? { data: { orderId } } : {}),
      })),
    });
}
export async function welcome(tx: Prisma.TransactionClient, user: { id: number; role: string }) {
  const tailor = user.role === 'TAILOR';
  await tx.notification.create({
    data: {
      userId: user.id,
      type: 'WELCOME',
      title: 'Welcome to DarziHunar!',
      body: tailor
        ? 'Your tailoring account has been created successfully. Complete your business profile and start growing your tailoring business.'
        : 'Your account has been created successfully. Discover talented local tailors and start your tailoring journey.',
    },
  });
  await operations(
    tx,
    'REGISTRATION',
    tailor ? 'New tailor' : 'New customer',
    tailor ? 'Review the new shop in Tailors.' : 'A customer joined DarziHunar.',
  );
}
