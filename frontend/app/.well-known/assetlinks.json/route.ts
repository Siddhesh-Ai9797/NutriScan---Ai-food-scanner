// Proves to Android that this website and the Android app have the same owner.
// ANDROID_CERT_SHA256 holds the fingerprints from Play Console, separated by commas.
import { ANDROID_PACKAGE } from "@/lib/site"

export const dynamic = "force-dynamic"

export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((f) => f.trim()).filter(Boolean)
  return Response.json(fingerprints.length ? [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
  }] : [])
}
