import { Controller, Get, Global, Module, NotFoundException, Param, Query, Res } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import type { Response } from "express";
import { Public, SkipRateLimit } from "../common/decorators";
import { StorageService } from "./storage.service";

const joinParam = (p: string | string[]) => (Array.isArray(p) ? p.join("/") : p);

/** Serves files for the `local` storage driver only (dev). With S3/R2 these routes 404. */
@ApiExcludeController()
@Controller("files")
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @SkipRateLimit()
  @Get("public/*path")
  async publicFile(@Param("path") path: string | string[], @Res() res: Response) {
    if (this.storage.driver !== "local") throw new NotFoundException();
    const { body, contentType } = await this.storage.readLocal("public", joinParam(path));
    res.setHeader("content-type", contentType);
    res.setHeader("cache-control", "public, max-age=86400");
    res.setHeader("x-content-type-options", "nosniff");
    res.send(body);
  }

  @Public()
  @Get("private/*path")
  async privateFile(@Param("path") path: string | string[], @Query("exp") exp: string, @Query("sig") sig: string, @Res() res: Response) {
    if (this.storage.driver !== "local") throw new NotFoundException();
    const key = joinParam(path);
    if (!sig || !this.storage.verifyLocalSignature(key, Number(exp), sig)) throw new NotFoundException();
    const { body, contentType } = await this.storage.readLocal("private", key);
    res.setHeader("content-type", contentType);
    res.setHeader("cache-control", "private, no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.send(body);
  }
}

@Global()
@Module({ controllers: [FilesController], providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
