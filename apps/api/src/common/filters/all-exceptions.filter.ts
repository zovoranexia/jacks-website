import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import { Prisma } from "@jackstl/database";
import type { Response } from "express";
import type { AppRequest } from "../decorators";

/** One consistent error envelope for every failure. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger("Exceptions");

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<AppRequest>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = "Internal server error";
    let code = "INTERNAL_ERROR";
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") message = body;
      else {
        const b = body as Record<string, unknown>;
        message = (b.message as string | string[]) ?? exception.message;
        if (typeof b.code === "string") code = b.code;
        if (b.details !== undefined) details = b.details;
      }
      if (code === "INTERNAL_ERROR") code = HttpStatus[status] ?? "ERROR";
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case "P2002":
          status = HttpStatus.CONFLICT;
          code = "CONFLICT";
          message = `Duplicate value for ${(exception.meta?.target as string[] | undefined)?.join(", ") ?? "unique field"}`;
          break;
        case "P2025":
          status = HttpStatus.NOT_FOUND;
          code = "NOT_FOUND";
          message = "Record not found";
          break;
        case "P2003":
          status = HttpStatus.CONFLICT;
          code = "CONFLICT";
          message = "Operation violates a relation constraint";
          break;
        default:
          this.log.error(`Prisma ${exception.code}: ${exception.message}`);
      }
    } else {
      this.log.error(exception instanceof Error ? exception.stack ?? exception.message : String(exception));
    }

    if (status >= 500 && exception instanceof HttpException) this.log.error(exception.stack ?? exception.message);

    res.status(status).json({
      statusCode: status,
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      requestId: req.id,
      path: req.originalUrl,
      timestamp: new Date().toISOString(),
    });
  }
}
