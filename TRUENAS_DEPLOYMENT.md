# Splittrip on TrueNAS

## Install from a checkout

1. Create a dataset for Splittrip, with subdirectories named `data`, `caddy-data` and `caddy-config`. Grant the app container (UID/GID 1000) read and write access to `data`.
2. In your checkout, copy `.env.example` to `.env`. Set `SPLITTRIP_DATASET_PATH` to the dataset path and `SPLITTRIP_DOMAIN` to your hostname. Leave the AI settings empty for a fresh, manual installation.
3. Point that hostname at your server. Allow TCP ports 80 and 443 to reach Caddy and optionally UDP 443 for HTTP/3. If you already run a proxy or prefer a tunnel, use the [custom app templates](deploy/truenas/README.md).
4. Build and start the app, then read the generated setup code.

```sh
docker compose --env-file .env -f compose.truenas.yaml up -d --build
docker compose --env-file .env -f compose.truenas.yaml exec app cat /data/setup-code
```

Open your HTTPS hostname and enter the code to create the administrator. The trip library starts empty. Invite other travelers under **Account → Administration → Registration**.

The setup code and session key persist in the data directory. If you supplied your own setup code in the environment, enter that value instead. Store a separate backup of your dataset. To update, run the same Compose command with the existing dataset. To rehearse first-time setup, use the [trial template](deploy/truenas/README.md) with its own volume.

[Optional AI](docs/AI.md) · [Snapshots and recovery](docs/OPERATIONS.md)
