import { useEffect, useState } from 'react';
import type { ToolId } from './data/tools';
import { TOOLS } from './data/tools';
import { checkBackendHealth } from './lib/pdfApiClient';
import { Navbar, type ModalKind } from './components/Navbar';
import { Homepage } from './components/Homepage';
import { ToolWorkspace } from './components/workspace/ToolWorkspace';
import { InfoModal } from './components/InfoModal';

function parseHashTool(): ToolId | null {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash.startsWith('tool/')) {
    const rawId = hash.slice(5);
    if (rawId === 'compress-pdf') return 'compress';
    const id = rawId as ToolId;
    if (id in TOOLS) return id;
  }
  return null;
}

export function App() {
  const [activeTool, setActiveTool] = useState<ToolId | null>(() => parseHashTool());
  const [modal, setModal] = useState<ModalKind>(null);
  const [backendOnline, setBackendOnline] = useState(false);

  useEffect(() => {
    const onHash = () => setActiveTool(parseHashTool());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    let mounted = true;
    const ping = async () => {
      const ok = await checkBackendHealth();
      if (mounted) setBackendOnline(ok);
    };
    ping();
    const timer = setInterval(ping, 12_000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const selectTool = (toolId: ToolId) => {
    window.location.hash = `#/tool/${toolId}`;
    setActiveTool(toolId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goHome = () => {
    window.location.hash = '';
    setActiveTool(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-dvh flex flex-col bg-white text-[#2c2f34]">
      <Navbar
        activeTool={activeTool}
        onGoHome={goHome}
        onSelectTool={selectTool}
        onOpenModal={setModal}
        backendOnline={backendOnline}
      />

      {activeTool ? (
        <ToolWorkspace key={activeTool} toolId={activeTool} onBackHome={goHome} />
      ) : (
        <Homepage onSelectTool={selectTool} backendOnline={backendOnline} />
      )}

      <InfoModal modal={modal} onClose={() => setModal(null)} />
    </div>
  );
}

export default App;
