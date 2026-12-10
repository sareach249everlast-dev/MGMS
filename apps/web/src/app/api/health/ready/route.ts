import { NextResponse } from "next/server";
import { parseWebServerEnv } from "@/lib/env";

export async function GET() {
  try {
    parseWebServerEnv();
    return NextResponse.json({
      status: "ready",
      service: "web",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        status: "not_ready",
        service: "web",
      },
      { status: 503 },
    );
  }
}
