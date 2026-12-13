import { Globe, Info, Smartphone, Wifi } from "lucide-react";
import QRCode from "qrcode";
import { phoneAccess, tunnelAccess } from "@/lib/server/access";

export const dynamic = "force-dynamic";

async function qr(value: string, width: number) {
  return QRCode.toString(value, {
    type: "svg",
    margin: 1,
    width,
    color: { dark: "#111014", light: "#ffffff" },
  });
}

export default async function SettingsPhonePage() {
  const access = phoneAccess();
  const tunnel = tunnelAccess();
  const primary = access?.points.find((point) => point.primary);
  const others = access?.points.filter((point) => !point.primary) ?? [];

  return (
    <section aria-labelledby="settings-phone" className="space-y-4">
      <h2 id="settings-phone" className="text-title font-semibold">
        Phone access
      </h2>

      {tunnel ? (
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <Globe className="size-4 text-muted-foreground" aria-hidden="true" />
            <p className="text-body font-medium">Remote access is on</p>
          </div>
          <p className="mt-2 text-caption text-muted-foreground">
            This phone can use mobile data. The URL is public; the key is still required. Anyone without the key sees a
            403 page.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <div
              className="w-[120px] shrink-0 rounded bg-white p-1 [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
              dangerouslySetInnerHTML={{ __html: await qr(tunnel.pairUrl, 120) }}
            />
            <div className="min-w-0">
              <p className="text-label font-medium break-words">{tunnel.url}</p>
              <p className="mt-1 text-caption text-muted-foreground">
                Scan the QR, or open the pairing link from the tunnel terminal once. Stop it with Ctrl+C in that
                terminal.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <Globe className="size-4 text-muted-foreground" aria-hidden="true" />
            <p className="text-body font-medium">Remote access is off</p>
          </div>
          <p className="mt-2 text-caption text-muted-foreground">
            Run <code className="font-mono">npm run tunnel</code> on the Mac to open a public HTTPS address. The key is
            still required. Keep this page open for the QR.
          </p>
        </div>
      )}

      {!access ? (
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-body font-medium">Access key not created yet.</p>
          <p className="mt-1 text-caption text-muted-foreground">
            Restart the portal with <code className="font-mono">npm run portal</code>. The dev script creates the key
            and binds the server to the local network.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
          <div className="rounded-lg border border-border bg-card p-4">
            {primary ? (
              <>
                <div
                  className="w-[232px] rounded-md bg-white p-2 [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
                  // The QR is generated locally from the pairing URL; no remote image is loaded.
                  dangerouslySetInnerHTML={{ __html: await qr(primary.pairUrl, 232) }}
                />
                <p className="mt-3 text-center text-caption text-muted-foreground">Scan once, then bookmark.</p>
              </>
            ) : (
              <p className="w-[232px] text-caption text-muted-foreground">
                The Mac has no network address. Join Wi-Fi or the hotspot first.
              </p>
            )}
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center gap-2">
                <Wifi className="size-4 text-muted-foreground" aria-hidden="true" />
                <p className="text-body font-medium">{primary ? primary.url : "No address"}</p>
              </div>
              <p className="mt-2 text-caption text-muted-foreground">
                {primary
                  ? `This is the current address on ${primary.interface}. It may change when the network changes, so scan a fresh QR if the page stops loading.`
                  : "Connect the Mac to the same Wi-Fi or hotspot as the phone."}
              </p>
              {others.length > 0 && (
                <div className="mt-3 border-t border-border pt-3">
                  <p className="text-caption text-muted-foreground">Other interfaces:</p>
                  <ul className="mt-1 space-y-0.5">
                    {others.map((point) => (
                      <li key={point.url} className="font-mono text-caption">
                        {point.url} <span className="text-muted-foreground">({point.interface})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center gap-2">
                <Smartphone className="size-4 text-muted-foreground" aria-hidden="true" />
                <p className="text-body font-medium">Android and iPhone both use the QR above</p>
              </div>
              <p className="mt-2 text-caption text-muted-foreground">
                It encodes the numeric address, which every phone browser resolves. The Bonjour name is optional:
                iPhone and Safari can use it, Android cannot.
              </p>
              <div className="mt-3 flex items-center gap-3 border-t border-border pt-3">
                <div
                  className="w-[88px] shrink-0 rounded bg-white p-1 [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: await qr(access.bonjourPairUrl, 88) }}
                />
                <div className="min-w-0">
                  <p className="font-mono text-caption break-all">{access.bonjourUrl}</p>
                  <p className="mt-1 text-caption text-muted-foreground">
                    Survives address changes, but only on iPhone or Safari via Bonjour.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center gap-2">
                <Smartphone className="size-4 text-muted-foreground" aria-hidden="true" />
                <p className="text-body font-medium">Android app</p>
              </div>
              <p className="mt-2 text-caption text-muted-foreground">
                Full-screen WebView. Finds the Mac by Bonjour, so the address can change. Tunnel mode takes any HTTPS URL.
              </p>
              <a
                href="/android/job-automate.apk"
                className="mt-3 inline-flex items-center rounded-md border border-border px-3 py-1.5 text-label font-medium hover:bg-secondary"
              >
                Download APK
              </a>
              <p className="mt-2 text-caption text-muted-foreground">
                Allow installs from this browser when Android asks. After install, paste the pairing link into the app
                once.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center gap-2">
                <Info className="size-4 text-muted-foreground" aria-hidden="true" />
                <p className="text-body font-medium">Before it works</p>
              </div>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-caption text-muted-foreground">
                <li>
                  Phone and Mac on the same network. Phone hotspot plus Mac on home Wi-Fi is not the same network.
                </li>
                <li>
                  On macOS, tick Auto-Join for the phone network once. Without it, the Mac stays on home Wi-Fi and the
                  phone cannot reach it.
                </li>
                <li>Allow incoming connections for node when macOS asks. Silent drops look like a dead server.</li>
                <li>The first visit must use the QR. After that the cookie keeps the device paired for a year.</li>
              </ol>
            </div>

            <p className="text-caption text-muted-foreground">
              Plain HTTP on the local network, not HTTPS. Do not enter passwords you reuse elsewhere.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
