# Pending Matchday fixture metadata — 2 January 2027

Status: **not applied**. Public Matchday 4–2 result/scoring is live (commit 3728136bf85332fe79bb4dda2ce85b1dd04f1668). Fictional mini-league settlement verified. Firebase public fixture reads show Jan 2, 5, 9 have correct kickoffs but Jan 2 has no ratingOpen or player map; the shared rating read returns temporarily unavailable. All three later January fixture IDs return null. Don't publish later rows until the corresponding live backend saves are tested.

For the existing authorized Firebase admin environment only: re-read and back up the exact fixture paths before making any change. Apply only missing or confirmed matching child paths under matchdayFixtures using a root-level multi-location update (not a whole-node import or replace). Do not change existing kickoff timestamps, rules, settings, or any group's records. If a registration now exists with a different ID/kickoff/player ordering, stop and resolve it rather than overwrite. Add future kickoffs only; do not set ratingOpen until the match actually finishes. The following is a proposed data patch, not a deployment configuration. Verify after applying. Test only a fictional group for Jan 2 rating and MoM save/read/reload; test all new future prediction saves and reload acknowledgement with a candidate fixture feed before adding those rows to public matchday-fixtures.json. If any operation is denied, leave live rows unchanged and report the blocker.

```json
{
  "matchdayFixtures/2027-01-18-brentford/kickoff": 1800302400000,
  "matchdayFixtures/2027-01-23-man-city/kickoff": 1800734400000,
  "matchdayFixtures/2027-01-30-newcastle/kickoff": 1801321200000,
  "matchdayFixtures/2027-01-02-man-utd/ratingOpen": true,
  "matchdayFixtures/2027-01-02-man-utd/players/p0": "Bart Verbruggen",
  "matchdayFixtures/2027-01-02-man-utd/players/p1": "Ferdi Kadıoğlu",
  "matchdayFixtures/2027-01-02-man-utd/players/p2": "Luka Vušković",
  "matchdayFixtures/2027-01-02-man-utd/players/p3": "Pascal Struijk",
  "matchdayFixtures/2027-01-02-man-utd/players/p4": "Olivier Boscagli",
  "matchdayFixtures/2027-01-02-man-utd/players/p5": "Pascal Groß",
  "matchdayFixtures/2027-01-02-man-utd/players/p6": "Chema Andrés",
  "matchdayFixtures/2027-01-02-man-utd/players/p7": "Diego Gómez",
  "matchdayFixtures/2027-01-02-man-utd/players/p8": "Jack Hinshelwood",
  "matchdayFixtures/2027-01-02-man-utd/players/p9": "Maxim De Cuyper",
  "matchdayFixtures/2027-01-02-man-utd/players/p10": "Charalampos Kostoulas",
  "matchdayFixtures/2027-01-02-man-utd/players/p11": "Mats Wieffer",
  "matchdayFixtures/2027-01-02-man-utd/players/p12": "Yasin Ayari",
  "matchdayFixtures/2027-01-02-man-utd/players/p13": "Jaouen Hadjam",
  "matchdayFixtures/2027-01-02-man-utd/players/p14": "Georginio Rutter",
  "matchdayFixtures/2027-01-02-man-utd/players/p15": "Costinha"
}
```

## Proposed public rows (not yet published to the fixture feed)

```json
[
  {
    "id": "2027-01-18-brentford",
    "home": "Brentford",
    "away": "Albion",
    "competition": "Premier League",
    "kickoff": "2027-01-18T20:00:00Z",
    "source": "https://www.brightonandhovealbion.com/match-centre?gameId=2645397"
  },
  {
    "id": "2027-01-23-man-city",
    "home": "Albion",
    "away": "Manchester City",
    "competition": "Premier League",
    "kickoff": "2027-01-23T20:00:00Z",
    "source": "https://www.brightonandhovealbion.com/match-centre?gameId=2645406"
  },
  {
    "id": "2027-01-30-newcastle",
    "home": "Newcastle United",
    "away": "Albion",
    "competition": "Premier League",
    "kickoff": "2027-01-30T15:00:00Z",
    "source": "https://www.brightonandhovealbion.com/match-centre?gameId=2645423"
  }
]
```

Notes: Public reads of the previously settled Ipswich, Fulham (league), and Spurs fixture records also showed kickoff only, so their shared post-match rating registration may need review; do not reorder or overwrite any existing player maps. Do not attempt historical prediction backfills. Preserve the existing app and home screen shortcut.
