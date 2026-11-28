# ZZX external media gateway

This release uses a public, read-only HTTPS media catalog. GitHub Pages serves the widget code; it does not store the media. Do not put credentials, private archives, signed private URLs, or a complete personal workspace in the public export. Only publish files you have rights to distribute. The daemon is intended for a dedicated public directory with trusted local writers, behind a hardened reverse proxy with TLS, rate limits, and request limits. The sample nginx configuration is not a production security certification.

## Local deployment

Python 3.10+ (standard library). Create a separate public media root containing these collection directories:

```
public-media/
  musicplayer/
  videoplayer/
  gif-war-chest/
  meme-war-chest/
  btc-gif/neutral/
  btc-gif-price/neutral/
```

For the Bitcoin GIF collections, the first folder beneath each collection is the condition ID used by the existing widget condition policies. Existing condition names are in the website's `conditions.json` files. The gateway generates the catalog and HTTP byte-range responses. For ZIP imports:

```bash
python tools/media-gateway/gateway.py import-zip --root /srv/public-media --archive gifs.zip --collection gif-war-chest
python tools/media-gateway/gateway.py serve --root /srv/public-media --host 127.0.0.1 --port 8787
```

Use the supplied nginx example with your real public HTTPS hostname, DNS and certificate. Configure `__partials/widgets/_shared/widget-sources.json`:

```json
{
  "schema": 1,
  "mediaSources": [
    {"name": "ZZX media gateway", "manifest": "https://media.example.org/catalog.json", "health": "https://media.example.org/health.json"},
    {"name": "IPFS mirror", "manifest": "https://gateway.example.org/ipfs/REPLACE_CID/catalog.json"}
  ],
  "feeds": {},
  "agents": {},
  "wordlist": null
}
```

Replace example hosts and CID; remove entries for sources not deployed. Catalog schema: `{"schema":1,"items":[{"id":"unique-id","collection":"gif-war-chest","title":"Title","url":"https://media.example.org/media/gif-war-chest/example.gif"}]}`. Relative URLs resolve against the manifest URL. BTC GIF items additionally accept `conditions` (array of condition IDs), `weight`, `enabled`. Media catalog entries must be HTTPS (same-origin HTTP only for development). For IPFS use pinned content and an HTTPS gateway, with relative URLs or absolute HTTPS URLs. A raw `ipfs://` URI is not directly consumed. Every configured manifest must return CORS-readable JSON. Public direct media must support the correct MIME types and byte ranges where relevant. No automatic private file access.

### Proton Drive, SFTP, LFS, IPFS

Proton Drive is a storage source, not assumed to expose a stable browser-readable media API through a shared folder link. Download/sync an explicitly public archive to the media gateway host via the supported client or a verified authorized sync tool, then import/extract on that host. Do not attempt to scrape private share keys or send account credentials to GitHub Pages. The actual share URL was not provided; direct Proton retrieval is not implemented or verified. You can schedule a local trusted sync process independently, preferably into a staging directory and atomically publish the completed collection. The ZIP importer rejects traversal, symlink entries, duplicate destinations and excessive declared size; it is an operator command, not a public upload endpoint. Failed imports can leave partial files: import to staging first.

SFTP is useful for authorized transfer to the local public export, not direct browser playback. Run the Python gateway on a desktop, server, or a compatible Android Python environment (Android background lifetime, permissions, networking, and HTTPS routing need device validation). Never forward unrestricted access to a workstation. Use a public HTTPS reverse proxy or authenticated outbound tunnel that exposes only this service. A GUI supervisor, native Android background service, and automated Proton downloader are not included. The gateway itself has CLI and long-running service mode.

Git LFS is an archival/mirroring option, not a guaranteed GitHub Pages media hosting solution. Use a compatible HTTPS object-serving endpoint; check quota and distribution rules. IPFS requires pinning/availability and public distribution is potentially persistent. A static HTTPS object store or CDN is a straightforward always-on mirror. No backend is configured by default. If all sources are unreachable, widgets state offline and retain the current DOM; already buffered content may continue to play. A failed media element reports unavailable. Health checks occur about every 30 seconds, catalog refreshed on first visit, daily within a session, or manual refresh (sources without a health endpoint revalidate the catalog at the health interval). Browser background throttling and network timeouts can delay detection. Catalog health does not guarantee that every file is accessible.

## Migrate existing GIFs

The separate migration ZIP contains the original 80 GIF files, organized by collection and condition. Extract it into the public media root, not the Git repository. Verify playback and external catalog first, then remove the old repo GIFs using the separately supplied conditional removal list. Do not delete the old policy, metadata or scripts. Existing media URLs are no longer referenced by the patched BTC GIF controllers. Existing local GIF libraries are retained in the repo until you explicitly remove them. Audio/video players use the JSON catalog as a playlist; direct M3U parsing/import is not included in this release.
