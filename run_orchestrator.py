import argparse
import json
from pathlib import Path

from agents.orchestrator import OrchestratorAgent


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the sovereign orchestration workflow")
    parser.add_argument("--input", default="/Users/aarondavid/Desktop/Sovereign Data Pipeline Defined - 2026-07-15 21.46.md", help="Path to the workflow markdown file")
    parser.add_argument("--output-dir", default="./workspace_outputs", help="Directory for generated workflow artifacts")
    parser.add_argument("--run-id", required=True, help="Same run ID used to obtain third-party verification receipts")
    parser.add_argument("--third-party-receipts", required=True, help="Local JSON file containing signed provider receipts")
    parser.add_argument("--third-party-fields", required=True, help="Local JSON file with exact selected values keyed by module ID")
    args = parser.parse_args()

    input_path = Path(args.input)
    if not input_path.exists():
        raise SystemExit(f"Input file not found: {input_path}")

    plan_text = input_path.read_text(encoding="utf-8")
    receipts = json.loads(Path(args.third_party_receipts).read_text(encoding="utf-8"))
    verified_fields = json.loads(Path(args.third_party_fields).read_text(encoding="utf-8"))
    agent = OrchestratorAgent(output_dir=Path(args.output_dir))
    result = agent.run(
        plan_text,
        third_party_receipts=receipts,
        third_party_verified_fields=verified_fields,
        require_third_party_validation=True,
        run_id=args.run_id,
    )
    print("Workflow completed")
    print(result["status"])
    print(result["extraction"])


if __name__ == "__main__":
    main()
