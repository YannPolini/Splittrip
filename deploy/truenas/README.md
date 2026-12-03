# TrueNAS custom app templates

These templates use a production image you build from the checkout. Select a registry and tag accessible to your TrueNAS host, then substitute that image reference everywhere the template says `registry.example.com/group/splittrip:1.0`. Authenticate the host to your registry if needed.

```sh
docker build -t registry.example.com/group/splittrip:1.0 .
docker push registry.example.com/group/splittrip:1.0
```

| Template | Use | Configure |
| --- | --- | --- |
| [Trial](compose.trial.yaml) | Rehearse a fresh install with a named volume | Choose a separate app name and an available host port. The default is 8789. |
| [LAN](compose.yaml) | Access on a trusted network | Replace `CHANGE_ME_POOL` with the pool containing the dedicated `apps/splittrip/data` directory. The default host port is 8788. |
| [Tunnel](compose.tunnel.yaml) | Access through Cloudflare Tunnel | Set the pool and tunnel token. Configure the tunnel to reach `http://app:3000`. |
| [Caddy](compose.public.yaml) | Serve HTTPS directly | Set the pool and domain, copy the [Caddyfile](Caddyfile) to the indicated location, and route ports 80 and 443 to the host. |

In **Apps → Install via YAML**, name the app and paste the edited template. For a dataset install, grant UID/GID 1000 read and write access to the dedicated data directory. The LAN and tunnel templates include a helper that sets ownership of that directory.

Once the app is healthy, open its app container shell and run `cat /data/setup-code`. Enter the code on the login screen and create your administrator account. The generated session key, setup code, SQLite database and snapshots persist in the mounted data directory. Keep this volume when updating.

[Checkout-based installation](../../TRUENAS_DEPLOYMENT.md) · [AI settings](../../docs/AI.md)
