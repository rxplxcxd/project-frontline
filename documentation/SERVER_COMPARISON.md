# A server for matches with other people — comparison and proposal

2026-12-30. **Nothing here is booked; that needs the owner's yes.** The game runs without any of it: against bots, on GitHub Pages, free of charge. Prices are from searches of that day; the providers' own pages could
not be opened from the machine this was written on, so look at them once more before booking.

## 1. What a match costs a server (measured)

`npx tsx tools/bench/server.ts`, the real server as a process of its own, eight people a room who run and shoot, Blackwater and Dead Freight, on a machine shared with other work:

| Rooms | Processor (share of one core) | Memory | Data to each player | Data sent |
|---|---|---|---|---|
| 1 | 8 % | 123 MB | 21.7 KB/s | 0.64 GB an hour |
| 4 (32 people) | 15 % | 138 MB | 21.0 KB/s | 2.5 GB an hour |

So the smallest machine of any provider is enough for a long time: a careful plan is ten rooms (80 people) at once on one core. What decides is **distance** (a server in Germany), **traffic** and **how much work it makes**. 100 hours of full
rooms are about 64 GB; 20 TB a month are more than 40 full rooms day and night. The island with 50 people was not measured online: it is not offered online yet.

## 2. The ways

| Way | Price a month | Data | For it | Against it |
|---|---|---|---|---|
| **Own small machine in Germany**, Hetzner CX23 or CAX11 (2 cores, 4 GB) | about 5.50 to 6.50 € since June 2026, plus VAT where it applies ([review](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/), [price change](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/)) | [20 TB](https://docs.hetzner.com/robot/general/traffic/) | cheapest per player, near, can be ended any time | set up and kept up to date by us; the same review found these sizes sold out several times in autumn 2026 |
| Own machine, netcup VPS 1000 (4 cores, 8 GB) | about 10 to 14 € ([review](https://valebyte.com/en/blog/netcup-review-2026-the-price-performance-king-and-its-fine-print/), [list](https://www.vpsbenchmarks.com/hosters/netcup/plans/vps-1000-g12-5)) | [included](https://www.netcup.com/en/server/vps) | strong, near | as above; look at the minimum term |
| [Colyseus Cloud](https://colyseus.io/pricing) (made for the server software we use) | from $15 for each location | [unlimited](https://docs.colyseus.io/cloud/pricing-billing) | least work: upload and it runs, encrypted address included | about three times the price |
| [Fly.io](https://fly.io/docs/about/pricing/) | from about $2 (256 MB, tight) or $8 with 1 GB | $0.02 a GB | little work, can sleep when nobody plays | every GB costs; a small machine shares its core, which may stutter |
| [Oracle, always free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm) (2 cores, 12 GB) | 0 € | included amount to be checked | free | halved [in 2026](https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/); machines with little to do may be taken away, and ours has little to do; no promise that it stays |
| Own computer at home | power only | own line | free, for an evening with friends | only while it is on; needs a tunnel, since the page may only talk to an encrypted address |

## 3. Proposal

1. **Now: nothing.** Everything that can be played today works without a server.
2. **As soon as you want to play with friends: one small machine at Hetzner in Germany** (about 6 € a month, no term), or netcup if it is sold out. One machine, one place; the browser is told its address in the settings, so moving later costs nothing.
3. Only when more than about 50 people play at the same time: a second one, or Colyseus Cloud if the upkeep becomes a burden.

## 4. What it needs from the owner

- The yes to one of the ways, and the account there (**in the owner's name and with the owner's means of payment; never in this repository**).
- An address: a name of one's own (about 10 € a year) or a free one from the provider.
- For the operation: privacy notice and imprint, since addresses of players reach the server.

After the yes, still to do here: installation with an encrypted address (the page is served by https, so the server must be too), automatic restart and updates, a limit of rooms, a look at load and errors, and the
address as the preset in the game. Accounts and progress in the cloud are a separate matter (V23, V24).
