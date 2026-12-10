import { Controller, Get, Inject } from "@nestjs/common";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../config/env.js";

@Controller("health")
export class HealthController {
  private readonly env: ServiceEnv;

  constructor(@Inject(SERVICE_ENV_TOKEN) env: ServiceEnv) {
    this.env = env;
  }

  @Get("live")
  live() {
    return {
      status: "ok",
      service: this.env.SERVICE_NAME,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("ready")
  ready() {
    return {
      status: "ready",
      service: this.env.SERVICE_NAME,
      databaseConfigured: Boolean(this.env.DATABASE_URL),
      timestamp: new Date().toISOString(),
    };
  }
}
