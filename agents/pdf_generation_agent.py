"""PDFGenerationAgent — sovereign identity PDF document renderer.

Generates signed, audit-grade PDF reports from pipeline run outputs.
Uses reportlab when available; falls back to a plain-text audit log
so the pipeline never hard-blocks on a missing dependency.

Output spec (per Operation Framework §4.3):
  - Title page with sovereign watermark
  - Identity token block (SHA-256 ID, run ID)
  - Executive briefing section (from synthesis agent output)
  - Data-mapped fields table
  - Validation report section (warnings / errors)
  - Audit chain footer (timestamps, LLM model used)
"""

from __future__ import annotations

import os
import base64
import hashlib
import hmac
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional
from xml.sax.saxutils import escape


class PDFGenerationAgent:
    """Renders a structured sovereign-identity PDF report.

    Usage::

        agent = PDFGenerationAgent(output_dir="/path/to/run/")
        path = agent.generate(
            run_id="abc123",
            briefing="...",
            mapped_fields={"user_email": ["x@y.z"]},
            validation_warnings=["cap 100 > 50"],
            llm_model="lmstudio:qwen3.5-9b-sushi-coder-rl-mlx",
        )
        print(f"PDF saved to {path}")
    """

    def __init__(self, output_dir: str = "."):
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def generate(
        self,
        run_id: str,
        briefing: str,
        mapped_fields: Optional[Dict[str, Any]] = None,
        validation_warnings: Optional[list] = None,
        validation_errors: Optional[list] = None,
        llm_model: str = "lmstudio:qwen3.5-9b-sushi-coder-rl-mlx",
        title: str = "Agape Sovereign — Identity Pipeline Report",
        third_party_receipts: Optional[list] = None,
        third_party_verified_fields: Optional[Dict[str, Dict[str, Any]]] = None,
        require_third_party_validation: bool = True,
    ) -> str:
        """Generate a PDF (or fallback text) report and return its path."""
        receipts = third_party_receipts or []
        validate_third_party_receipts(
            receipts,
            run_id=run_id,
            required=require_third_party_validation,
            verified_fields=third_party_verified_fields,
        )
        try:
            return self._generate_pdf(
                run_id, briefing, mapped_fields or {},
                validation_warnings or [], validation_errors or [],
                llm_model, title, receipts,
            )
        except Exception as exc:
            # Graceful fallback — never block the pipeline
            return self._generate_text_fallback(
                run_id, briefing, mapped_fields or {},
                validation_warnings or [], str(exc), receipts,
            )

    # ── reportlab renderer ──────────────────────────────────────────────

    def _generate_pdf(
        self, run_id, briefing, mapped_fields,
        warnings, errors, llm_model, title, third_party_receipts,
    ) -> str:
        from reportlab.lib.pagesizes import LETTER  # type: ignore
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle  # type: ignore
        from reportlab.lib.units import inch  # type: ignore
        from reportlab.lib import colors  # type: ignore
        from reportlab.platypus import (  # type: ignore
            SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable,
        )

        out_path = str(self.output_dir / f"sovereign_report_{run_id[:8]}.pdf")
        doc = SimpleDocTemplate(out_path, pagesize=LETTER,
                                leftMargin=0.9*inch, rightMargin=0.9*inch,
                                topMargin=inch, bottomMargin=inch)
        styles = getSampleStyleSheet()
        story = []

        # Title
        title_style = ParagraphStyle("title", parent=styles["Title"],
                                     textColor=colors.HexColor("#00D4FF"),
                                     spaceAfter=10)
        story.append(Paragraph(title, title_style))
        story.append(Paragraph(
            f"Run ID: {run_id} &nbsp;&nbsp; Generated: "
            f"{datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
            styles["Normal"],
        ))
        story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#333")))
        story.append(Spacer(1, 0.15*inch))

        # Executive briefing
        story.append(Paragraph("Executive Briefing", styles["Heading2"]))
        for para in briefing.split("\n\n"):
            if para.strip():
                story.append(Paragraph(para.strip(), styles["Normal"]))
                story.append(Spacer(1, 0.05*inch))
        story.append(Spacer(1, 0.1*inch))

        # Mapped fields table
        if mapped_fields:
            story.append(Paragraph("Extracted Data Fields", styles["Heading2"]))
            table_data = [["Field", "Values"]]
            for label, vals in mapped_fields.items():
                table_data.append([label, ", ".join(str(v) for v in vals[:5])])
            t = Table(table_data, colWidths=[2*inch, 4.5*inch])
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1a1a2e")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1),
                 [colors.HexColor("#0d0d1a"), colors.HexColor("#111126")]),
                ("TEXTCOLOR", (0, 1), (-1, -1), colors.HexColor("#e0e0e0")),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#333")),
            ]))
            story.append(t)
            story.append(Spacer(1, 0.1*inch))

        # Validation section
        if warnings or errors:
            story.append(Paragraph("Validation Report", styles["Heading2"]))
            for w in warnings:
                story.append(Paragraph(f"⚠ {w}", styles["Normal"]))
            for e in errors:
                story.append(Paragraph(f"✗ {e}", styles["Normal"]))
            story.append(Spacer(1, 0.1*inch))

        if third_party_receipts:
            story.append(Paragraph("Third-Party Verification", styles["Heading2"]))
            for receipt in third_party_receipts:
                summary = (
                    f"Provider: {escape(receipt['providerLabel'])} ({escape(receipt['providerId'])}) · "
                    f"Module: {escape(receipt['moduleId'])} · Status: {escape(receipt['status'])}"
                )
                story.append(Paragraph(summary, styles["Normal"]))
                story.append(Paragraph(
                    f"Fields: {escape(', '.join(receipt['fields']))} · Purpose: {escape(receipt['purpose'])}",
                    styles["Normal"],
                ))
                story.append(Paragraph(
                    f"Retention: {escape(receipt['dataRetention'])} · Privacy: {escape(receipt['privacyPolicyUrl'])}",
                    styles["Normal"],
                ))
                story.append(Paragraph(
                    f"Input commitment: {receipt['inputCommitment']} · Receipt SHA-256: {receipt['digest']} · Gateway HMAC: {receipt['signature']}",
                    styles["Normal"],
                ))
                for check in receipt.get("checks", []):
                    story.append(Paragraph(f"• {escape(check)}", styles["Normal"]))
            story.append(Spacer(1, 0.1*inch))

        # Audit footer
        story.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#444")))
        processing_note = (
            "Local LLM inference · consented external provider checks listed above"
            if third_party_receipts else "Local LLM inference · no third-party verification calls recorded"
        )
        story.append(Paragraph(
            f"Generated by <b>{escape(llm_model)}</b> · Agape Sovereign Enclave · "
            f"sovereign.nyc · {processing_note}",
            styles["Normal"],
        ))

        doc.build(story)
        return out_path

    # ── plain-text fallback ────────────────────────────────────────────

    def _generate_text_fallback(self, run_id, briefing, mapped_fields, warnings, exc_note, third_party_receipts):
        out_path = str(self.output_dir / f"sovereign_report_{run_id[:8]}.txt")
        ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        lines = [
            "=" * 70,
            "AGAPE SOVEREIGN — IDENTITY PIPELINE REPORT (text fallback)",
            f"Run ID : {run_id}",
            f"Generated: {ts}",
            f"Note: PDF rendering unavailable ({exc_note})",
            "=" * 70,
            "",
            "EXECUTIVE BRIEFING",
            "-" * 40,
            briefing,
            "",
        ]
        if mapped_fields:
            lines.append("EXTRACTED FIELDS")
            lines.append("-" * 40)
            for label, vals in mapped_fields.items():
                lines.append(f"  {label}: {', '.join(str(v) for v in vals[:5])}")
            lines.append("")
        if warnings:
            lines.append("VALIDATION WARNINGS")
            lines.append("-" * 40)
            for w in warnings:
                lines.append(f"  ⚠  {w}")
            lines.append("")
        if third_party_receipts:
            lines.append("THIRD-PARTY VERIFICATION")
            lines.append("-" * 40)
            for receipt in third_party_receipts:
                lines.append(
                    f"  {receipt['providerLabel']} ({receipt['providerId']}) / {receipt['moduleId']}: "
                    f"{receipt['status']} — fields: {', '.join(receipt['fields'])}"
                )
                lines.append(f"    Purpose: {receipt['purpose']}; retention: {receipt['dataRetention']}")
                lines.append(f"    Privacy: {receipt['privacyPolicyUrl']}")
                lines.append(f"    Input commitment: {receipt['inputCommitment']}; SHA-256: {receipt['digest']}; Gateway HMAC: {receipt['signature']}")
                lines.extend(f"    - {check}" for check in receipt.get("checks", []))
            lines.append("")
        lines.append("Generated by lmstudio:qwen3.5-9b-sushi-coder-rl-mlx")
        lines.append(
            "Provider disclosure: consented fields were sent to the listed external verification providers."
            if third_party_receipts else "No third-party verification receipts were attached to this report."
        )
        Path(out_path).write_text("\n".join(lines), encoding="utf-8")
        return out_path


def validate_third_party_receipts(
    receipts, run_id: str, required: bool = False,
    verified_fields: Optional[Dict[str, Dict[str, Any]]] = None,
) -> None:
    """Validate TPA receipt integrity before allowing a PDF export.

    This verifies the locally generated SHA-256 envelope, HMAC receipt signature,
    and pipeline binding. The signature proves the local gateway emitted the
    receipt; it does not independently prove that a remote provider's decision was true.
    """
    if not receipts:
        if required:
            raise ValueError("Third-party verification is required before PDF export.")
        return
    if not isinstance(receipts, list) or len(receipts) > 64:
        raise ValueError("Invalid third-party verification receipts.")

    for receipt in receipts:
        if not isinstance(receipt, dict):
            raise ValueError("Invalid third-party verification receipt.")
        required_fields = {
            "version", "runId", "moduleId", "providerId", "providerLabel",
            "privacyPolicyUrl", "dataRetention", "purpose", "status",
            "fields", "checks", "issuedAt", "inputCommitment", "digest", "signature",
        }
        if set(receipt.keys()) != required_fields:
            raise ValueError("Third-party receipt has a missing or unexpected field.")
        if (
            receipt["version"] != 1
            or receipt["runId"] != run_id
            or not isinstance(receipt["moduleId"], str)
            or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", receipt["moduleId"])
            or not isinstance(receipt["providerId"], str)
            or not re.fullmatch(r"[a-z0-9][a-z0-9._-]{1,63}", receipt["providerId"])
            or not isinstance(receipt["providerLabel"], str)
            or not 1 <= len(receipt["providerLabel"]) <= 80
            or not isinstance(receipt["privacyPolicyUrl"], str)
            or not receipt["privacyPolicyUrl"].startswith("https://")
            or len(receipt["privacyPolicyUrl"]) > 2048
            or not isinstance(receipt["dataRetention"], str)
            or not 1 <= len(receipt["dataRetention"]) <= 200
            or receipt["purpose"] != "Verify user-selected Architect-processed fields before PDF export."
            or receipt["status"] not in {"verified", "not_verified", "inconclusive"}
            or not isinstance(receipt["fields"], list)
            or not 1 <= len(receipt["fields"]) <= 20
            or any(not isinstance(field, str) or len(field) > 64 for field in receipt["fields"])
            or not isinstance(receipt["checks"], list)
            or any(not isinstance(check, str) or len(check) > 100 for check in receipt["checks"])
            or not re.fullmatch(r"[a-f0-9]{64}", str(receipt["inputCommitment"]))
            or not re.fullmatch(r"[a-f0-9]{64}", str(receipt["digest"]))
            or not re.fullmatch(r"[a-f0-9]{64}", str(receipt["signature"]))
            or not isinstance(receipt["issuedAt"], str)
            or len(receipt["issuedAt"]) > 40
        ):
            raise ValueError("Third-party receipt failed schema or pipeline binding validation.")

        body = {key: value for key, value in receipt.items() if key not in {"digest", "signature"}}
        canonical = json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
        expected = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        if not hmac.compare_digest(expected, receipt["digest"]):
            raise ValueError("Third-party receipt digest mismatch.")
        encoded_key = os.environ.get("TPA_RECEIPT_HMAC_KEY", "")
        try:
            key = base64.urlsafe_b64decode(encoded_key + "=" * (-len(encoded_key) % 4))
        except Exception as exc:
            raise ValueError("Third-party receipt signing key is invalid.") from exc
        if len(key) < 32:
            raise ValueError("Third-party receipt signing key is unavailable or too short.")
        signed_body = {**body, "digest": receipt["digest"]}
        signed_canonical = json.dumps(signed_body, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
        expected_signature = hmac.new(key, signed_canonical.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected_signature, receipt["signature"]):
            raise ValueError("Third-party receipt signature mismatch.")
        if verified_fields is None or receipt["moduleId"] not in verified_fields:
            raise ValueError("Verified input fields are required to bind the receipt to this PDF handoff.")
        input_canonical = json.dumps(
            verified_fields[receipt["moduleId"]], ensure_ascii=False, sort_keys=True,
            separators=(",", ":"), allow_nan=False,
        )
        input_digest = hmac.new(key, f"tpa-input-v1:{input_canonical}".encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(input_digest, receipt["inputCommitment"]):
            raise ValueError("Third-party receipt does not match the verified input fields.")
        if required and receipt["status"] != "verified":
            raise ValueError("Third-party verification did not pass; PDF export is blocked.")
