import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      const code = (exception as { code?: unknown })?.code;
      const safeCode =
        typeof code === 'string' && /^(P[0-9]{4}|[0-9A-Z]{5}|ECONNREFUSED|ETIMEDOUT)$/.test(code)
          ? code
          : 'unknown';
      Logger.error(
        'HTTP ' +
          status +
          ' ' +
          request.method +
          ' ' +
          (request.route?.path ?? 'unmatched') +
          ' code=' +
          safeCode +
          (safeCode === 'P2022' ? ' Check Prisma migrations.' : ''),
        'API',
      );
    }
    const message = exception instanceof HttpException ? exception.getResponse() : 'Internal server error';

    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
