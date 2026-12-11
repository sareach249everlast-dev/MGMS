import { Module } from "@nestjs/common";
import { parseServiceEnv, SERVICE_ENV_TOKEN } from "./config/env.js";
import { HealthController } from "./health/health.controller.js";
import { GatewayProxyController } from "./proxy/gateway-proxy.controller.js";
import { GatewayProxyService } from "./proxy/gateway-proxy.service.js";

@Module({
  controllers: [HealthController, GatewayProxyController],
  providers: [
    {
      provide: SERVICE_ENV_TOKEN,
      useFactory: () => parseServiceEnv(),
    },
    GatewayProxyService,
  ],
})
export class AppModule {}
