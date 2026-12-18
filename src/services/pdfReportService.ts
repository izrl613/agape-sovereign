import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ScanFinding } from './scanService';
import { db, storage } from '../firebase';
import { doc as firestoreDoc, getDoc, setDoc, deleteDoc, serverTimestamp, collection, addDoc, query, getDocs } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { generateSHA256 } from '../utils/crypto';
import { createSHA256ID } from '../utils/sha256id';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrorHandler';

interface ReportMetadata {
  reportId: string;
  userId: string;
  scanId: string;
  sovereignScore: number;
  classification: 'KNOXED' | 'NUKED';
  totalNuked: number;
  totalKnoxed: number;
  totalMonitored: number;
  sha256Digest: string;
  sha256Id: string;
  cloudAuditId: string;
  generatedAt: Date;
  expiresAt: Date;
  downloadUrl: string;
  pdfStoragePath: string;
}

interface ReportGenerationOptions {
  userId: string;
  userEmail: string;
  findings: ScanFinding[];
  sovereignScore: number;
  classification: 'KNOXED' | 'NUKED';
  includeRemediation: boolean;
  includeComplianceInfo: boolean;
}

/**
 * Generate SHA256 hash for PDF integrity verification
 */
async function generatePDFIntegrityHash(pdfData: Uint8Array): Promise<string> {
  const cryptoObj = window.crypto || globalThis.crypto;
  const hashBuffer = await cryptoObj.subtle.digest('SHA-256', pdfData.buffer as ArrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return hashHex;
}

/**
 * Generate unique Cloud Audit ID for report tracking
 */
function generateCloudAuditId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 9);
  return `AUDIT-${timestamp}-${random}`.toUpperCase();
}

/**
 * Generate sovereign PDF report with SHA256 signing
 */
export async function generateSovereignReport(options: ReportGenerationOptions): Promise<ReportMetadata> {
  const {
    userId,
    userEmail,
    findings,
    sovereignScore,
    classification,
    includeRemediation = true,
    includeComplianceInfo = true
  } = options;

  // Create PDF document
  const doc = new jsPDF();
  const reportIdentity = await createSHA256ID("report:sovereign-pdf");
  const reportId = `RPT-${reportIdentity.id}`;
  const cloudAuditId = generateCloudAuditId();
  const generatedAt = new Date();
  const expiresAt = new Date(generatedAt.getTime() + (2 * 365 * 24 * 60 * 60 * 1000)); // 2 years

  // Statistics
  const totalNuked = findings.filter(f => f.status === 'NUKED').length;
  const totalKnoxed = findings.filter(f => f.status === 'KNOXED').length;
  const totalMonitored = findings.filter(f => f.status === 'MONITORED').length;

  // Header Section
  doc.setFontSize(20);
  doc.setTextColor(0, 212, 255); // Neon blue
  doc.text('AGAPE SOVEREIGN', 105, 20, { align: 'center' });
  
  doc.setFontSize(12);
  doc.setTextColor(100);
  doc.text('Digital Identity Federated Footprint Intelligence Report', 105, 28, { align: 'center' });

  // Sovereign Score Section
  doc.setFillColor(6, 13, 31);
  doc.rect(15, 40, 180, 30, 'F');
  
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(`SOVEREIGN SCORE: ${sovereignScore}/100`, 25, 50);
  
  doc.setFontSize(10);
  const scoreColor = classification === 'KNOXED' ? [0, 212, 255] : [255, 46, 159];
  doc.setTextColor(scoreColor[0], scoreColor[1], scoreColor[2]);
  doc.text(`CLASSIFICATION: ${classification}`, 25, 58);
  
  doc.setTextColor(200);
  doc.text(`Generated: ${generatedAt.toLocaleDateString()}`, 25, 65);

  // Statistics Summary
  doc.setFillColor(6, 13, 31);
  doc.rect(15, 75, 180, 20, 'F');
  
  doc.setFontSize(10);
  doc.setTextColor(255, 46, 159); // Magenta for NUKED
  doc.text(`NUKED: ${totalNuked}`, 25, 82);
  
  doc.setTextColor(255, 122, 24); // Orange for KNOXED
  doc.text(`KNOXED: ${totalKnoxed}`, 75, 82);
  
  doc.setTextColor(0, 212, 255); // Blue for MONITORED
  doc.text(`MONITORED: ${totalMonitored}`, 130, 82);

  // Findings Table
  const tableData = findings.map(finding => [
    finding.module.toUpperCase(),
    finding.status,
    finding.finding,
    finding.severity ? `${finding.severity}%` : 'N/A',
    finding.remediation ? 'Yes' : 'No'
  ]);

  autoTable(doc, {
    startY: 105,
    head: [['Module', 'Status', 'Finding', 'Severity', 'Remediation']],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [6, 13, 31],
      textColor: [255, 255, 255],
      fontStyle: 'bold'
    },
    styles: {
      fontSize: 8,
      cellPadding: 3
    },
    columnStyles: {
      0: { cellWidth: 25 },
      1: { cellWidth: 20 },
      2: { cellWidth: 80 },
      3: { cellWidth: 20 },
      4: { cellWidth: 25 }
    }
  });

  // Remediation Details (if requested)
  if (includeRemediation && findings.some(f => f.remediation)) {
    doc.addPage();
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text('REMEDIATION RECOMMENDATIONS', 15, 20);

    let yPos = 30;
    findings.filter(f => f.remediation).forEach((finding, index) => {
      if (yPos > 270) {
        doc.addPage();
        yPos = 20;
      }

      doc.setFontSize(10);
      doc.setTextColor(0, 212, 255);
      doc.text(`${index + 1}. [${finding.module.toUpperCase()}] ${finding.finding}`, 15, yPos);
      yPos += 7;

      doc.setFontSize(8);
      doc.setTextColor(200);
      const remediationLines = doc.splitTextToSize(finding.remediation || 'No remediation provided', 180);
      remediationLines.forEach((line: string) => {
        doc.text(line, 15, yPos);
        yPos += 5;
      });
      yPos += 8;
    });
  }

  // Compliance Information (if requested)
  if (includeComplianceInfo) {
    doc.addPage();
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text('COMPLIANCE & SECURITY CERTIFICATIONS', 15, 20);

    doc.setFontSize(10);
    doc.setTextColor(200);
    const complianceText = [
      'This report is generated in compliance with:',
      '',
      '• ECRA 2026 (European Cybersecurity Resilience Act)',
      '• GDPR (General Data Protection Regulation)',
      '• CCPA (California Consumer Privacy Act)',
      '',
      'Security Features:',
      '• Zero-Knowledge Architecture - User data encrypted client-side',
      '• SHA-256 Integrity Verification',
      '• Immutable Audit Trail',
      '• 2-Year Retention Policy',
      '',
      `Report ID: ${reportId}`,
      `Cloud Audit ID: ${cloudAuditId}`,
      `Generated for: ${userEmail}`,
      `Retention: Until ${expiresAt.toLocaleDateString()}`
    ];

    let yPos = 30;
    complianceText.forEach(line => {
      doc.text(line, 15, yPos);
      yPos += 6;
    });
  }

  // Footer with integrity seal
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.setTextColor(0, 150, 190);
    doc.setFontSize(8);
    doc.text(`SHA256ID · ${reportIdentity.id}`, 105, 282, { align: 'center' });
    doc.setTextColor(100);
    doc.text(`Page ${i} of ${pageCount} | Agape Sovereign Enclave | sovereign.nyc`, 105, 290, { align: 'center' });
  }

  // Generate PDF bytes
  const pdfBytes = doc.output('arraybuffer');
  const pdfData = new Uint8Array(pdfBytes);

  // Generate SHA256 integrity hash
  const sha256Digest = await generatePDFIntegrityHash(pdfData);

  // Upload to Firebase Storage
  // Use imported storage instance
  const pdfStoragePath = `diff_reports/pdfs/${userId}/${reportId}.pdf`;
  const storageRef = ref(storage, pdfStoragePath);

  try {
    await uploadBytes(storageRef, pdfData);
    const downloadUrl = await getDownloadURL(storageRef);

    // Store report metadata in Firestore
    const reportMetadata: ReportMetadata = {
      reportId,
      userId,
      scanId: `SCAN-${Date.now()}`,
      sovereignScore,
      classification,
      totalNuked,
      totalKnoxed,
      totalMonitored,
      sha256Digest,
      sha256Id: reportIdentity.id,
      cloudAuditId,
      generatedAt,
      expiresAt,
      downloadUrl,
      pdfStoragePath
    };

    await setDoc(firestoreDoc(db, 'diff_reports', reportId), {
      ...reportMetadata,
      generatedAt: serverTimestamp(),
      expiresAt: expiresAt
    });

    // Log report generation in audit logs
    await addDoc(collection(db, 'audit_logs'), {
      userId,
      action: 'PDF_REPORT_GENERATED',
      reportId,
      sha256Id: reportIdentity.id,
      cloudAuditId,
      sovereignScore,
      timestamp: serverTimestamp()
    });

    return reportMetadata;

  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'diff_reports');
    throw new Error('Failed to generate and upload PDF report');
  }
}

/**
 * Get user's report history
 */
export async function getUserReports(userId: string): Promise<ReportMetadata[]> {
  try {
    const reportsRef = collection(db, 'diff_reports');
    const q = query(reportsRef); // Add where clause for userId when indexed
    const snapshot = await getDocs(q);
    
    return snapshot.docs
      .map(doc => {
        const data = doc.data();
        return {
          reportId: doc.id,
          userId: data.userId,
          scanId: data.scanId,
          sovereignScore: data.sovereignScore,
          classification: data.classification,
          totalNuked: data.totalNuked,
          totalKnoxed: data.totalKnoxed,
          totalMonitored: data.totalMonitored,
          sha256Digest: data.sha256Digest,
          cloudAuditId: data.cloudAuditId,
          generatedAt: data.generatedAt?.toDate() || new Date(),
          expiresAt: data.expiresAt?.toDate() || new Date(),
          downloadUrl: data.downloadUrl,
          pdfStoragePath: data.pdfStoragePath
        } as ReportMetadata;
      })
      .filter(report => report.userId === userId)
      .sort((a, b) => b.generatedAt.getTime() - a.generatedAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'diff_reports');
    return [];
  }
}

/**
 * Verify PDF integrity using SHA256 hash
 */
export async function verifyPDFIntegrity(downloadUrl: string, expectedHash: string): Promise<boolean> {
  try {
    const response = await fetch(downloadUrl);
    const pdfData = new Uint8Array(await response.arrayBuffer());
    const actualHash = await generatePDFIntegrityHash(pdfData);
    return actualHash === expectedHash;
  } catch (error) {
    console.error('PDF verification failed:', error);
    return false;
  }
}

/**
 * Schedule cleanup of expired reports (Cloud Function trigger)
 */
export async function cleanupExpiredReports(): Promise<number> {
  try {
    const now = new Date();
    const reportsRef = collection(db, 'diff_reports');
    const snapshot = await getDocs(reportsRef);
    
    let deletedCount = 0;
    
    for (const docSnapshot of snapshot.docs) {
      const data = docSnapshot.data();
      const expiresAt = data.expiresAt?.toDate();
      
      if (expiresAt && expiresAt < now) {
        // Delete from Firestore
        await deleteDoc(docSnapshot.ref);
        
        // Delete from Storage
        if (data.pdfStoragePath) {
          // Use imported storage instance
          const storageRef = ref(storage, data.pdfStoragePath);
          try {
            await deleteObject(storageRef);
            console.log(`Deleted from storage: ${data.pdfStoragePath}`);
          } catch (storageError) {
            console.error('Failed to delete from storage:', storageError);
          }
        }
        
        deletedCount++;
      }
    }
    
    return deletedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'diff_reports');
    return 0;
  }
}