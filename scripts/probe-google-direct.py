"""Bounded proof of direct Google Explore access; does not change app providers.

Setup (isolated, ignored dependencies):
  python -m pip install --target .runtime/google-probe flights==0.11.1
Run from the project folder:
  python scripts/probe-google-direct.py --origin ATL --departure YYYY-MM-DD

Uses a plain HTTP client: no browser impersonation, cookies, proxy rotation,
automatic retries or CAPTCHA handling. A rejection is reported as a rejection.
The unpriced destinations and outbound arrival dates are never turned into
bookable fares or round-trip return dates.
"""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if "onedrive" in str(ROOT).lower():
    raise SystemExit("Workspace must be outside OneDrive.")
sys.path.insert(0, str(ROOT / ".runtime" / "google-probe"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="ATL")
    parser.add_argument("--departure", required=True)
    parser.add_argument("--region", default="ANYWHERE", choices=["ANYWHERE", "EUROPE", "NORTH_AMERICA", "SOUTH_AMERICA", "ASIA", "AFRICA", "OCEANIA"])
    parser.add_argument("--currency", default="USD", choices=["USD", "EUR", "CHF"])
    args = parser.parse_args()
    try:
        import httpx
        import fli.search.explore as explore
        from fli.models import Airport, ExploreRegion, ExploreSearchFilters, TripType
    except ImportError:
        raise SystemExit("Install the isolated flights==0.11.1 dependencies shown in this script's header.")

    class PlainClient:
        def post(self, *, url, data, headers, **_):
            # Deliberately ignore the library's Chrome impersonation option.
            # Explicitly preserve normal certificate verification and do not
            # follow a redirect to a consent/login/challenge page.
            return httpx.post(url, content=data, headers={**headers, "User-Agent": "Getaway-direct-probe/0.1"}, timeout=20, follow_redirects=False)

    filters = ExploreSearchFilters(origin=Airport[args.origin.upper()], destination=ExploreRegion[args.region], departure_date=args.departure, trip_type=TripType.ONE_WAY)
    search = explore.SearchExplore()
    search.client = PlainClient()
    explore.EXPLORE_ATTEMPTS = 1
    report = {"checkedAt": datetime.now(timezone.utc).isoformat(), "origin": args.origin.upper(), "departure": args.departure, "region": args.region, "currency": args.currency, "requestsAllowed": 1, "transport": "plain HTTP; no cookies, impersonation or retries", "status": "unverified"}
    try:
        result = search.search(filters, currency=args.currency, language="en", country="us")
        rows = [d.model_dump(mode="json") for d in result.destinations]
        eligible = [d for d in rows if d.get("price") is not None and d.get("currency") == args.currency and d.get("departure_date") == args.departure and d.get("destination_airport")]
        report.update(status="ok", returned=len(rows), usableOneWayFares=len(eligible), destinations=rows)
    except Exception as exc:
        # Do not emit response bodies, headers, tokens or cookies.
        report.update(status="failed", errorType=type(exc).__name__, providerCode=getattr(exc, "code", None))
    output = ROOT / "test-results" / "google-direct-probe.json"
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "destinations"}, indent=2))
    print("Report:", output)
    return 0 if report["status"] == "ok" else 1


if __name__ == "__main__":
    raise SystemExit(main())
