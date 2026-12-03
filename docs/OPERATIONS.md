# Backups and development

The administrator can issue a temporary password from **Administration → Accounts**. The traveler chooses a new password at their next sign-in.

Splittrip stores shared data in SQLite. While running, it schedules snapshots at midnight and noon in the Europe/Vienna timezone and keeps the newest 60 automatic snapshots. The administrator can also create and restore snapshots. Restoring first creates a safety copy. Keep a separate backup of the data volume for recovery if the host disk fails.

## Development

Start the fictional demo with Node.js 24 or newer. From the project directory, run `npm ci`, then `npm run dev`, and open [the development server](http://127.0.0.1:3010). It uses the demo accounts listed in the [README](../README.md).

```sh
npm run lint
npm test
```

`npm test` runs the production build, TypeScript checks and test suite. The responsive web app is the full client. For the Expo development client, point `EXPO_PUBLIC_API_URL` at a backend reachable from the device and run `npm run native`.

The [release checklist](RELEASE.md) tracks the steps for a public release. The [architecture guide](../ARCHITECTURE.md) covers routing, trip membership, SQLite storage and how concurrent receipt edits are merged.

## Load the downloadable Docker image

The Linux/amd64 image on the [release page](https://github.com/YannPolini/Splittrip/releases) can be transferred to a host without rebuilding. Verify the archive against the published SHA-256 checksum, then run

```sh
docker load -i splittrip-1.0.0-linux-amd64.tar.gz
docker run -d --name splittrip --restart unless-stopped -p 127.0.0.1:3000:3000 -v splittrip-data:/data splittrip:1.0.0
docker exec splittrip cat /data/setup-code
```

Open [first-time setup](http://127.0.0.1:3000/login). On other architectures, build from the source archive with Docker Compose.
