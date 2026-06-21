import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import { useTheme } from '@mui/material';
import type { TupleNodeData } from '../../utils/tupleGraphParser';

interface TupleNodeProps {
  data: TupleNodeData;
}

export const TupleNode = memo(({ data }: TupleNodeProps) => {
  const theme = useTheme();
  const accent = theme.palette.primary.main;

  // Border / shadow change based on selection vs highlight state.
  let border: string;
  let boxShadow: string;
  if (data.isSelected) {
    border = `3px solid ${accent}`;
    boxShadow = `0 0 0 3px ${accent}55, 0 4px 12px rgba(0,0,0,0.35)`;
  } else if (data.highlighted) {
    border = `2px solid ${accent}`;
    boxShadow = '0 2px 8px rgba(0,0,0,0.25)';
  } else {
    border = '2px solid rgba(255,255,255,0.35)';
    boxShadow = '0 2px 4px rgba(0,0,0,0.2)';
  }

  const containerStyle: React.CSSProperties = {
    width: '180px',
    minHeight: '52px',
    height: 'auto',
    padding: '10px 14px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    background: data.color,
    color: '#fff',
    textShadow: '0 1px 2px rgba(0,0,0,0.55)',
    fontSize: '13px',
    fontWeight: 500,
    lineHeight: 1.4,
    textAlign: 'center',
    borderRadius: '8px',
    border,
    boxShadow,
    opacity: data.dimmed ? 0.25 : 1,
    cursor: 'pointer',
    userSelect: 'none',
    transition: 'all 0.2s ease',
    boxSizing: 'border-box',
  };

  const handleStyle: React.CSSProperties = {
    background: '#555',
    width: '8px',
    height: '8px',
    borderRadius: '4px',
    border: '2px solid #fff',
    zIndex: 1,
  };

  return (
    <div style={containerStyle}>
      <Handle type="target" position={Position.Left} style={handleStyle} isConnectable={false} />
      <div
        style={{
          width: '100%',
          overflow: 'visible',
          whiteSpace: 'normal',
          wordBreak: 'break-word',
        }}
      >
        {data.label}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        style={handleStyle}
        isConnectable={false}
        id={`source-${data.fullId}`}
      />
    </div>
  );
});

TupleNode.displayName = 'TupleNode';
