import React from 'react';
import styled from 'styled-components';
import { SOVEREIGN_PALETTE, NEON } from '../theme/tokens';

export { NEON };

export const SovereignCard = styled.div`
  background: ${SOVEREIGN_PALETTE.surface};
  border-radius: 12px;
  padding: 20px;
  color: ${SOVEREIGN_PALETTE.ice};
  transition: transform 0.2s ease;

  &:hover {
    transform: translateY(-2px);
  }
`;

export const NeonButton = styled.button<{ variant?: 'magenta' | 'blue' | 'orange' }>`
  padding: 12px 24px;
  border-radius: 8px;
  border: none;
  cursor: pointer;
  font-weight: 600;
  color: ${SOVEREIGN_PALETTE.ice};
  transition: all 0.3s ease;

  background: ${props => {
    switch(props.variant) {
      case 'magenta': return SOVEREIGN_PALETTE.magenta;
      case 'orange': return SOVEREIGN_PALETTE.orange;
      default: return SOVEREIGN_PALETTE.cyan;
    }
  }};

  &:hover {
    filter: brightness(1.2);
    box-shadow: 0 0 15px ${props => {
      switch(props.variant) {
        case 'magenta': return SOVEREIGN_PALETTE.magenta;
        case 'orange': return SOVEREIGN_PALETTE.orange;
        default: return SOVEREIGN_PALETTE.cyan;
      }
    }};
  }
`;

export const SovereignLabel = styled.label`
  display: block;
  margin-bottom: 8px;
  font-size: 0.875rem;
  color: ${NEON.textMuted};
  font-weight: 500;
`;

export const NeonInput = styled.input`
  width: 100%;
  padding: 10px;
  background: ${SOVEREIGN_PALETTE.surface};
  border: 1px solid ${NEON.textMuted};
  border-radius: 6px;
  color: ${SOVEREIGN_PALETTE.ice};
  outline: none;

  &:focus {
    border-color: ${SOVEREIGN_PALETTE.cyan};
    box-shadow: 0 0 8px ${SOVEREIGN_PALETTE.cyan};
  }
`;

export const GlassCard = styled.div`
  background: rgba(17, 24, 48, 0.72);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(0, 212, 255, 0.2);
  border-radius: 16px;
  color: ${SOVEREIGN_PALETTE.ice};
  box-shadow: 0 8px 32px rgba(11, 16, 32, 0.45);
`;

export const NeonText = styled.span<{ color?: 'cyan' | 'magenta' | 'orange' | 'ice' }>`
  color: ${props => {
    switch (props.color) {
      case 'magenta': return SOVEREIGN_PALETTE.magenta;
      case 'orange': return SOVEREIGN_PALETTE.orange;
      case 'ice': return SOVEREIGN_PALETTE.ice;
      default: return SOVEREIGN_PALETTE.cyan;
    }
  }};
  text-shadow: 0 0 10px ${props => {
    switch (props.color) {
      case 'magenta': return SOVEREIGN_PALETTE.magenta;
      case 'orange': return SOVEREIGN_PALETTE.orange;
      case 'ice': return 'rgba(248, 250, 252, 0.4)';
      default: return SOVEREIGN_PALETTE.cyan;
    }
  }};
`;
