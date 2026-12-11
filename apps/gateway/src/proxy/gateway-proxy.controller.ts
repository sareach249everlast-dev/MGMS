import { All, Controller, Inject, Req, Res } from "@nestjs/common";
import { GatewayProxyService, type GatewayProxyRequest } from "./gateway-proxy.service.js";

interface HttpResponseLike {
  status(code: number): this;
  setHeader(name: string, value: string): this;
  send(body?: unknown): unknown;
}

/**
 * Default-deny perimeter catch-all controller for `/api/v1/*`.
 * Runs after Express body parsing (preserving 400 BAD_REQUEST on malformed JSON)
 * and delegates all authentication, session checks, RBAC, and upstream proxying.
 */
@Controller("api/v1")
export class GatewayProxyController {
  constructor(@Inject(GatewayProxyService) private readonly proxyService: GatewayProxyService) {}

  @All()
  async handleRoot(@Req() req: GatewayProxyRequest, @Res() res: HttpResponseLike) {
    return this.dispatch(req, res);
  }

  @All("*path")
  async handleWildcard(@Req() req: GatewayProxyRequest, @Res() res: HttpResponseLike) {
    return this.dispatch(req, res);
  }

  private async dispatch(req: GatewayProxyRequest, res: HttpResponseLike) {
    const result = await this.proxyService.handleApiRequest(req);
    for (const [headerName, headerValue] of Object.entries(result.headers)) {
      res.setHeader(headerName, headerValue);
    }
    return res.status(result.status).send(result.body);
  }
}
