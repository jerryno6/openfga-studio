import { useCallback, useEffect, useMemo } from 'react';
import ReactFlow, {
  Background,
  Controls,
  ReactFlowProvider,
  useReactFlow,
  useNodesState,
  useEdgesState,
  getRectOfNodes,
  getTransformForBounds,
  Panel,
  type Node,
  type Edge,
} from 'reactflow';
import { useTheme, IconButton, Tooltip } from '@mui/material';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import { toPng } from 'html-to-image';
import { TupleNode } from './TupleNode';
import {
  layoutWithDagre,
  getReachable,
  type TupleNodeData,
  type TupleEdgeData,
} from '../../utils/tupleGraphParser';
import 'reactflow/dist/style.css';

// Defined at module scope + memoized constant so React Flow does not warn about
// a new nodeTypes object on every render.
const NODE_TYPES = {
  tupleNode: TupleNode,
} as const;

const DIMMED_EDGE_OPACITY = 0.15;
const CHECK_ALLOWED_COLOR = '#4caf50';
const CHECK_DENIED_COLOR = '#f44336';

interface TupleGraphProps {
  nodes: Node<TupleNodeData>[];
  edges: Edge<TupleEdgeData>[];
  typeColors: Record<string, string>;
  direction: 'downstream' | 'upstream';
  onSelect: (
    selectedId: string | null,
    reachable: { nodeIds: Set<string>; edgeIds: Set<string> } | null
  ) => void;
  edgeCheckResults?: Record<string, 'allowed' | 'denied'>;
}

const DownloadButton = () => {
  const { getNodes } = useReactFlow();
  const theme = useTheme();

  const downloadImage = useCallback(async () => {
    const flow = document.querySelector('.react-flow') as HTMLElement | null;
    if (!flow) return;

    const nodes = getNodes();
    const nodesBounds = getRectOfNodes(nodes);
    const transform = getTransformForBounds(
      nodesBounds,
      nodesBounds.width,
      nodesBounds.height,
      0.5,
      2
    );

    const options = {
      backgroundColor: theme.palette.background.default,
      height: nodesBounds.height + 80,
      width: nodesBounds.width + 80,
      style: {
        transform: `translate(${transform[0]}px, ${transform[1]}px) scale(${transform[2]})`,
      },
    };

    try {
      const dataUrl = await toPng(flow, options);
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = 'tuple-graph.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Failed to download graph:', error);
    }
  }, [getNodes, theme.palette.background.default]);

  return (
    <Tooltip title="Download Graph">
      <IconButton
        onClick={downloadImage}
        sx={{
          bgcolor: theme.palette.background.paper,
          boxShadow: 1,
          '&:hover': { bgcolor: theme.palette.action.hover },
        }}
      >
        <FileDownloadIcon />
      </IconButton>
    </Tooltip>
  );
};

const TupleGraphInner = ({
  nodes: nodesProp,
  edges: edgesProp,
  typeColors,
  direction,
  onSelect,
  edgeCheckResults,
}: TupleGraphProps) => {
  const theme = useTheme();
  const accent = theme.palette.primary.main;

  const [nodes, setNodes, onNodesChange] = useNodesState<TupleNodeData>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<TupleEdgeData>([]);

  // Re-seed + re-layout whenever the incoming nodes/edges/direction change.
  // Dagre layout is always LR; `direction` only affects highlight traversal.
  useEffect(() => {
    const laidOut = layoutWithDagre(nodesProp, edgesProp, 'LR');
    setNodes(laidOut);
    setEdges(edgesProp.map((e) => ({ ...e })));
  }, [nodesProp, edgesProp, direction, setNodes, setEdges]);

  // Recolor edges when verify check() results arrive (or are cleared), while
  // preserving any current highlight state on the edges.
  useEffect(() => {
    setEdges((prev) =>
      prev.map((e) => {
        const result = edgeCheckResults?.[e.id];
        if (!result) {
          // Strip any previous check colors; keep highlight styling intact by
          // only clearing the stroke when it matched a check color.
          const prevStroke = e.style?.stroke;
          if (prevStroke === CHECK_ALLOWED_COLOR || prevStroke === CHECK_DENIED_COLOR) {
            return { ...e, style: { ...e.style, stroke: accent } };
          }
          return e;
        }
        const color = result === 'allowed' ? CHECK_ALLOWED_COLOR : CHECK_DENIED_COLOR;
        return {
          ...e,
          animated: true,
          style: { ...e.style, stroke: color, strokeWidth: 2, opacity: 1 },
        };
      })
    );
  }, [edgeCheckResults, accent, setEdges]);

  const onNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node<TupleNodeData>) => {
      const reachable = getReachable(node.id, edges, direction);

      setNodes((prev) =>
        prev.map((n) => ({
          ...n,
          data: {
            ...n.data,
            isSelected: n.id === node.id,
            highlighted: reachable.nodeIds.has(n.id),
            dimmed: !reachable.nodeIds.has(n.id),
          },
        }))
      );

      setEdges((prev) =>
        prev.map((e) => {
          const isReachable = reachable.edgeIds.has(e.id);
          const checkColor = edgeCheckResults?.[e.id];
          const stroke = checkColor
            ? checkColor === 'allowed'
              ? CHECK_ALLOWED_COLOR
              : CHECK_DENIED_COLOR
            : accent;
          if (isReachable) {
            return {
              ...e,
              animated: true,
              style: { ...e.style, stroke, strokeWidth: 2, opacity: 1 },
            };
          }
          return {
            ...e,
            animated: false,
            style: { ...e.style, opacity: DIMMED_EDGE_OPACITY },
          };
        })
      );

      onSelect(node.id, reachable);
    },
    [edges, direction, accent, edgeCheckResults, onSelect, setNodes, setEdges]
  );

  const onPaneClick = useCallback(() => {
    setNodes((prev) =>
      prev.map((n) => ({
        ...n,
        data: {
          ...n.data,
          isSelected: false,
          highlighted: false,
          dimmed: false,
        },
      }))
    );
    setEdges((prev) =>
      prev.map((e) => ({
        ...e,
        animated: false,
        style: { ...e.style, stroke: undefined, opacity: undefined },
      }))
    );
    onSelect(null, null);
  }, [onSelect, setNodes, setEdges]);

  const styles = useMemo(
    () => ({
      background: theme.palette.background.default,
      width: '100%',
      height: '100%',
      borderRadius: '8px',
      overflow: 'hidden',
    }),
    [theme.palette.background.default]
  );

  const controlsStyle = useMemo(
    () => ({
      backgroundColor: theme.palette.background.paper,
      borderColor: theme.palette.divider,
      borderRadius: '6px',
      padding: '4px',
      button: {
        backgroundColor: theme.palette.background.paper,
        color: theme.palette.text.primary,
        borderRadius: '4px',
        '&:hover': {
          backgroundColor: theme.palette.action.hover,
        },
      },
    }),
    [
      theme.palette.background.paper,
      theme.palette.divider,
      theme.palette.text.primary,
      theme.palette.action.hover,
    ]
  );

  const legendEntries = useMemo(() => Object.entries(typeColors), [typeColors]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeClick={onNodeClick}
      onPaneClick={onPaneClick}
      nodeTypes={NODE_TYPES}
      fitView
      fitViewOptions={{ padding: 0.4, duration: 600 }}
      minZoom={0.2}
      maxZoom={2}
      style={styles}
      proOptions={{ hideAttribution: true }}
      nodesDraggable={true}
      nodesConnectable={false}
      attributionPosition="bottom-right"
    >
      <Background
        color={theme.palette.mode === 'dark' ? '#555' : '#e0e0e0'}
        gap={24}
        size={1.5}
      />
      <Controls style={controlsStyle} showInteractive={false} position="bottom-right" />
      <Panel position="top-right" style={{ marginTop: '8px', marginRight: '8px' }}>
        <DownloadButton />
      </Panel>
      {legendEntries.length > 0 && (
        <Panel position="bottom-left">
          <div
            style={{
              padding: '8px 12px',
              background: theme.palette.background.paper,
              borderRadius: '6px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              fontSize: '13px',
              color: theme.palette.text.secondary,
              boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
              maxWidth: '100%',
              width: 'auto',
              border: `1px solid ${theme.palette.divider}`,
            }}
          >
            {legendEntries.map(([type, color]) => (
              <span
                key={type}
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <div
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: '4px',
                    background: color,
                    border: `1px solid ${theme.palette.divider}`,
                  }}
                />
                {type}
              </span>
            ))}
          </div>
        </Panel>
      )}
    </ReactFlow>
  );
};

export const TupleGraph = (props: TupleGraphProps) => {
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <ReactFlowProvider>
        <TupleGraphInner {...props} />
      </ReactFlowProvider>
    </div>
  );
};

export default TupleGraph;
