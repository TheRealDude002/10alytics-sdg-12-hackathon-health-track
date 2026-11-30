"""Run-log capture and validation-suite primitives.

- Tee: writes stdout to both the console and the run log (no timestamps ->
  two runs produce byte-identical logs; the run label goes to stderr only).
- pipeline_log: context manager installing the Tee for the duration of the
  pipeline (Sections A-J).
- rowcount / systems_present: R5 helpers - row counts printed and asserted
  after EVERY merge / groupby; no system_id may ever go missing.
- Suite: collects Validation Suite checks (Sections 1-5) into the exported
  results table (17_validation_suite_results.csv).
"""
import sys

import pandas as pd


class Tee:
    """Write stdout to both console and a log file (no timestamps -> deterministic)."""

    def __init__(self, path):
        self.file = open(path, "w", encoding="utf-8")
        self.stdout = sys.stdout

    def write(self, data):
        self.stdout.write(data)
        try:
            self.file.write(data)
        except ValueError:  # file already closed during interpreter shutdown
            pass

    def flush(self):
        try:
            self.stdout.flush()
        except Exception:
            pass
        try:
            self.file.flush()
        except ValueError:
            pass


class pipeline_log:
    """Context manager: tee stdout into `path` for the duration of the block."""

    def __init__(self, path):
        self.path = path
        self._tee = None

    def __enter__(self):
        self._tee = Tee(self.path)
        sys.stdout = self._tee
        return self

    def __exit__(self, exc_type, exc, tb):
        t = sys.stdout
        if isinstance(t, Tee):
            sys.stdout = t.stdout
            try:
                t.file.flush()
            except ValueError:
                pass
            try:
                t.file.close()
            except Exception:
                pass
        return False


def rowcount(label, df, expected=None):
    """R5: print (and assert) the row count after every merge / groupby step."""
    n = len(df)
    if expected is not None:
        ok = "OK" if n == expected else "!! MISMATCH !!"
        print(f"  [ROWCOUNT {ok}] {label}: {n} (expected {expected})")
        if n != expected:
            raise SystemExit(f"FATAL: row count mismatch at {label}: {n} != {expected}")
    else:
        print(f"  [ROWCOUNT] {label}: {n}")
    return n


def systems_present(label, df, col="system_id", universe=None):
    """Validation Suite S1: no system_id may go missing in any step."""
    got = sorted(df[col].dropna().unique().tolist())
    missing = [s for s in universe if s not in set(got)]
    extra_ids = [s for s in got if s not in set(universe)]
    ok = (not missing) and (not extra_ids)
    print(f"  [SYSTEMS {'OK' if ok else '!! MISSING !!'}] {label}: "
          f"{len(got)} distinct system_id (expected {len(universe)}); "
          f"missing={missing[:10]} extra={extra_ids[:10]}")
    if not ok:
        raise SystemExit(f"FATAL: system_id set changed at {label}")
    return ok


class Suite:
    """Collects Universal Validation Suite checks (Sections 1-5).

    Every check is recorded into a results table that is exported as
    17_validation_suite_results.csv and summarised in results_summary.json.
    """

    def __init__(self):
        self.results = []  # (section, check, detail, passed, n_total, n_pass)

    def check(self, section, check, detail, passed, n_total=None, n_pass=None):
        self.results.append((section, check, detail, bool(passed), n_total, n_pass))
        status = "PASS" if passed else "FAIL"
        extra = ""
        if n_total is not None:
            extra = f" [{n_pass}/{n_total}]"
        print(f"  [SUITE {status}]{extra} {check}: {detail}")

    def dataframe(self):
        return pd.DataFrame(self.results,
                            columns=["suite_section", "check", "detail", "passed",
                                     "n_total", "n_pass"])

    def n_failed(self):
        return int(sum(1 for r in self.results if not r[3]))
