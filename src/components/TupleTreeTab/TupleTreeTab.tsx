import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Paper,
  Typography,
  Button,
  Chip,
  ToggleButton,
  ToggleButtonGroup,
  CircularProgress,
  Alert,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { TupleGraph } from './TupleGraph';
import { OpenFGAService } from '../../services/OpenFGAService';
import { buildTupleGraph, type TupleNodeData, type TupleEdgeData } from '../../utils/tupleGraphParser';
import type { RelationshipTuple } from '../../utils/tupleHelper';
import type { Node, Edge } from 'reactflow';

interface TupleTreeTabProps {
  storeId: string;
  authModelId: string;
  currentModel: string;
}

type Direction = 'downstream' | 'upstream';

interface TupleGraphData {
  nodes: Node<TupleNodeData>[];
  edges: Edge<TupleEdgeData>[];
  typeColors: Record<string, string>;
}

const EMPTY_GRAPH: TupleGraphData = { nodes: [], edges: [], typeColors: {} };

export default function TupleTreeTab({ storeId, authModelId }: TupleTreeTabProps) {
  const [tuples, setTuples] = useState<RelationshipTuple[]>([]);
  const [graph, setGraph] = useState<TupleGraphData>(EMPTY_GRAPH);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [direction, setDirection] = useState<Direction>('downstream');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reachable, setReachable] = useState<{
    nodeIds: Set<string>;
    edgeIds: Set<string>;
  } | null>(null);
  const [edgeCheckResults, setEdgeCheckResults] = useState<
    Record<string, 'allowed' | 'denied'>
  >({});
  const [verifying, setVerifying] = useState(false);
  const [verifySummary, setVerifySummary] = useState<string | null>(null);
  const [capWarning] = useState(false);

  const resetSelection = useCallback(() => {
    setSelectedId(null);
    setReachable(null);
    setEdgeCheckResults({});
    setVerifySummary(null);
  }, []);

  const loadTuples = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    setError(null);
    resetSelection();
    try {
      const fetched = await OpenFGAService.listAllTuples(storeId);
      setTuples(fetched);
      setGraph(buildTupleGraph(fetched));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tuples.');
      setTuples([]);
      setGraph(EMPTY_GRAPH);
    } finally {
      setLoading(false);
    }
  }, [storeId, resetSelection]);

  useEffect(() => {
    void loadTuples();
  }, [loadTuples]);

  const handleDirectionChange = useCallback(
    (_event: React.MouseEvent<HTMLElement>, value: Direction | null) => {
      if (value === null) return;
      setDirection(value);
      // Reachability changes, so any current highlight is no longer valid.
      resetSelection();
    },
    [resetSelection]
  );

  const handleSelect = useCallback(
    (
      id: string | null,
      r: { nodeIds: Set<string>; edgeIds: Set<string> } | null
    ) => {
      setSelectedId(id);
      setReachable(r);
      setEdgeCheckResults({});
      setVerifySummary(null);
    },
    []
  );

  const handleVerify = useCallback(async () => {
    if (!authModelId || !reachable) return;
    const targetEdges = graph.edges.filter((e) => reachable.edgeIds.has(e.id));
    if (targetEdges.length === 0) return;

    setVerifying(true);
    try {
      const results = await Promise.all(
        targetEdges.map(async (e) => {
          const relation = e.data?.relation ?? '';
          const res = await OpenFGAService.check(
            storeId,
            { user: e.source, relation, object: e.target },
            authModelId
          );
          return { id: e.id, allowed: res.allowed };
        })
      );

      const map: Record<string, 'allowed' | 'denied'> = {};
      let allowedCount = 0;
      results.forEach((r) => {
        map[r.id] = r.allowed ? 'allowed' : 'denied';
        if (r.allowed) allowedCount += 1;
      });
      setEdgeCheckResults(map);
      setVerifySummary(`${allowedCount}/${results.length} allowed`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  }, [authModelId, reachable, graph.edges, storeId]);

  const reachableCount =
    reachable && selectedId ? reachable.nodeIds.size - 1 : 0;
  const isEmpty = !loading && graph.nodes.length === 0;

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <Paper
        elevation={1}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          flexWrap: 'wrap',
          p: 1.5,
          mb: 1,
        }}
      >
        <Button
          variant="outlined"
          size="small"
          startIcon={<RefreshIcon />}
          onClick={() => void loadTuples()}
          disabled={loading || !storeId}
        >
          Refresh
        </Button>

        <ToggleButtonGroup
          size="small"
          exclusive
          value={direction}
          onChange={handleDirectionChange}
        >
          <ToggleButton value="downstream">Downstream</ToggleButton>
          <ToggleButton value="upstream">Upstream</ToggleButton>
        </ToggleButtonGroup>

        <Typography variant="body2" color="text.secondary">
          {tuples.length} tuples · {graph.nodes.length} nodes
        </Typography>

        {selectedId && (
          <>
            <Chip
              size="small"
              color="primary"
              variant="outlined"
              label={`Selected: ${selectedId} — ${reachableCount} reachable`}
            />
            <Button
              variant="contained"
              size="small"
              onClick={() => void handleVerify()}
              disabled={!authModelId || !reachable || verifying}
              startIcon={
                verifying ? <CircularProgress size={16} color="inherit" /> : undefined
              }
            >
              Verify with check()
            </Button>
            {verifySummary && (
              <Typography variant="body2" color="text.secondary">
                {verifySummary}
              </Typography>
            )}
          </>
        )}

        {loading && <CircularProgress size={20} />}
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 1 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {capWarning && (
        <Alert severity="info" sx={{ mb: 1 }}>
          Only a subset of tuples is shown — the store has more tuples than the
          page cap.
        </Alert>
      )}

      <Box sx={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {isEmpty ? (
          <Box
            sx={{
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              p: 2,
            }}
          >
            <Typography variant="body1" color="text.secondary">
              No tuples in this store yet. Add tuples in the Tuples tab.
            </Typography>
          </Box>
        ) : (
          <TupleGraph
            nodes={graph.nodes}
            edges={graph.edges}
            typeColors={graph.typeColors}
            direction={direction}
            onSelect={handleSelect}
            edgeCheckResults={edgeCheckResults}
          />
        )}
      </Box>
    </Box>
  );
}
