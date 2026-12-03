# Splittrip

**Put it on the trip.** Share a shopping list, split receipts item by item, and see who pays whom. Works in a phone or desktop browser. AI is optional.

![Four illustrated trip cards from the fictional demo](docs/screenshots/trips.jpg)

## Try the demo

```sh
docker compose -f compose.demo.yaml up -d --build
```

Open [the demo](http://127.0.0.1:3011). Sign in as `mira` (administrator), or `rowan`, `leila`, or `theo` (travelers). All four use `PostcardTrip26`. Try **Annecy lake weekend** as Mira, then open a private window as Rowan to see the other side of a payment. The demo has its own data volume.

| Trip home | Settle up |
| --- | --- |
| [![Annecy spending by traveler](docs/screenshots/trip-home.jpg)](docs/screenshots/trip-home.jpg) | [![Annecy repayments](docs/screenshots/settle-up.jpg)](docs/screenshots/settle-up.jpg) |

## Host your own

Download and extract the source archive from [Releases](https://github.com/YannPolini/Splittrip/releases) or clone this repository. Open a terminal in the project directory and run

```sh
docker compose up -d --build
docker compose exec app cat /data/setup-code
```

Open [first-time setup](http://127.0.0.1:3000/login) and enter the setup code. Your first account is the administrator. The library starts empty. Invite others from **Account → Administration → Registration**, then select their accounts when creating a trip. Share the app over HTTPS for access beyond this computer.

Choose a currency when creating a trip. All receipts, splits, and repayments on that trip use it. If you repay someone in another currency, record the equivalent amount in the trip currency. Existing trips use EUR.

[TrueNAS installation](TRUENAS_DEPLOYMENT.md) · [AI setup](docs/AI.md) · [Backups and development](docs/OPERATIONS.md)

The [MIT license](LICENSE) permits personal and commercial use, modification, and redistribution with attribution.
