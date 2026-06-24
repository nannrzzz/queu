import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';

interface EmailPreviewEntry {
  id: string;
  label: string;
  subject: string;
  html: string;
}

export function EmailPreview() {
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const [previews, setPreviews] = useState<EmailPreviewEntry[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const loadPreviews = async () => {
      setLoading(true);
      try {
        const clerkToken = await getToken();
        if (!clerkToken) {
          console.warn('[EmailPreview] No Clerk token available');
          return;
        }

        const res = await fetch('/api/admin/email-preview', {
          headers: { Authorization: `Bearer ${clerkToken}` },
        });
        if (!res.ok) {
          console.warn('[EmailPreview] /api/admin/email-preview returned', res.status);
          return;
        }

        const data = await res.json() as { previews: EmailPreviewEntry[] };
        if (!mounted) return;
        const nextPreviews = data.previews ?? [];
        setPreviews(nextPreviews);
        setSelectedId((prev) => prev || nextPreviews[0]?.id || '');
      } catch (err) {
        console.error('[EmailPreview] Failed to load previews', err);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadPreviews();
    return () => {
      mounted = false;
    };
  }, [getToken]);

  const selectedPreview = useMemo(
    () => previews.find((preview) => preview.id === selectedId) ?? previews[0] ?? null,
    [previews, selectedId]
  );

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Email Preview</h1>
          <p className="text-sm text-muted-foreground mt-1">Transactional templates with sample data</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => navigate('/admin')}>
          Back to Admin
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : previews.length === 0 ? (
        <div className="border border-border rounded-xl p-6 bg-card">
          <p className="text-sm text-muted-foreground">No previews available.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4">
          <div className="border border-border rounded-xl bg-card p-2 h-fit">
            <div className="space-y-1">
              {previews.map((preview) => {
                const isSelected = preview.id === (selectedPreview?.id ?? '');
                return (
                  <button
                    key={preview.id}
                    type="button"
                    onClick={() => setSelectedId(preview.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors border ${
                      isSelected
                        ? 'bg-primary/10 border-primary/30 text-foreground'
                        : 'bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    {preview.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Subject: {selectedPreview?.subject ?? '—'}
            </p>
            <iframe
              title="Email preview"
              srcDoc={selectedPreview?.html ?? ''}
              style={{ width: '100%', height: '700px', border: '1px solid #e5e7eb', borderRadius: '12px', background: '#fff' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
