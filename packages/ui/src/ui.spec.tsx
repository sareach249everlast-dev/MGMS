import { renderToStaticMarkup } from "react-dom/server";
import {
  AlertBanner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  MoneyDisplay,
  StatusBadge,
  formatNativeCurrency,
} from "./index.js";

describe("@wgms/ui", () => {
  it("formats KHR and USD natively and renders Unknown for null estimates (BR-04, BR-05)", () => {
    expect(formatNativeCurrency("200000", "KHR")).toBe("200,000 KHR");
    expect(formatNativeCurrency("150.5", "USD")).toBe("$150.50 USD");
    expect(formatNativeCurrency(null, null)).toBe("Unknown");
    expect(renderToStaticMarkup(<MoneyDisplay amount={null} currency="USD" />)).toContain(
      "Unknown",
    );
  });

  it("renders accessible labels, button busy states, and semantic alerts", () => {
    const badgeHtml = renderToStaticMarkup(<StatusBadge status="REQUIRES_CORRECTION" />);
    expect(badgeHtml).toContain("Correction Required");

    const alertHtml = renderToStaticMarkup(
      <AlertBanner tone="error" title="Version conflict">
        Reload and review before retrying.
      </AlertBanner>,
    );
    expect(alertHtml).toContain('role="alert"');
    expect(alertHtml).toContain("Version conflict");

    const btnHtml = renderToStaticMarkup(<Button loading>Submit Gift</Button>);
    expect(btnHtml).toContain("disabled");
    expect(btnHtml).toContain('aria-busy="true"');

    const cardHtml = renderToStaticMarkup(
      <Card>
        <CardHeader>
          <CardTitle>Summary</CardTitle>
        </CardHeader>
        <CardContent>Ready</CardContent>
      </Card>,
    );
    expect(cardHtml).toContain("Summary");
  });
});
