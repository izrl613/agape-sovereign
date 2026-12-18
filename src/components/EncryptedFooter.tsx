import React, { useEffect, useState } from 'react';
import { NEON } from './UI';
import { createSHA256ID } from '../utils/sha256id';

interface EncryptedFooterProps {
  moduleId: string;
  uid?: string; // retained for backwards compatibility; never used as hash input
  compact?: boolean;
  storedHash?: string; // retained for backwards compatibility; never used as hash input
  showFullHash?: boolean;
  style?: React.CSSProperties;
}

/** Displays a pseudonymous SHA256ID generated from random origin-local entropy. */
export const EncryptedFooter: React.FC<EncryptedFooterProps> = ({ moduleId, compact = false, showFullHash = false, style = {} }) => {
  const [record, setRecord] = useState<{id:string;fullHash:string}|null>(null);
  useEffect(() => {
    let live = true;
    createSHA256ID('module:' + moduleId).then(value => { if (live) setRecord(value); }).catch(() => { if (live) setRecord(null); });
    return () => { live = false; };
  }, [moduleId]);
  const id = record?.id || 'AGP-ID-UNAVAILABLE';
  if (compact) return <div style={{display:'flex',justifyContent:'center',alignItems:'center',paddingTop:8,borderTop:'1px solid rgba(0,212,255,.08)',fontFamily:"'Share Tech Mono'",fontSize:'.58rem',letterSpacing:'.1em',color:NEON.blue,...style}}>SHA256ID · {id}</div>;
  return <div style={{marginTop:16,paddingTop:12,borderTop:'1px solid rgba(0,212,255,.1)',textAlign:'center',fontFamily:"'Share Tech Mono'",...style}}>
    <div style={{fontSize:'.58rem',letterSpacing:'.16em',color:NEON.textMuted}}>SOVEREIGN MODULE INTEGRITY REFERENCE</div>
    <div style={{fontSize:'.72rem',fontWeight:700,letterSpacing:'.12em',color:NEON.blue,marginTop:5}}>SHA256ID · {id}</div>
    {showFullHash && record && <div style={{fontSize:'.48rem',color:NEON.textMuted,wordBreak:'break-all',marginTop:6}}>SHA-256 · {record.fullHash}</div>}
  </div>;
};
