type Action = 'delete' | 'upload' | 'download'

export function AtlasActionIcon({ action, size = 16 }: { action: Action; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`atlas-action-icon atlas-action-${action}`}>
    {action === 'delete' ? <>
      <path d="M5 10l1 10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-10M10 12v5m4-5v5"/>
      <path className="atlas-trash-lid" d="M3 7h18M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
      <circle className="atlas-trash-piece" cx="16" cy="3" r="2" fill="currentColor" stroke="none"/>
    </> : action === 'upload' ? <>
      <path d="M6.5 17a4.5 4.5 0 0 1 0-9 5.7 5.7 0 0 1 10.9 1.4 3.8 3.8 0 1 1 .3 7.6"/>
      <path className="atlas-transfer-arrow" d="M12 21V10m-4 4 4-4 4 4"/>
    </> : <>
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>
      <path className="atlas-transfer-arrow" d="M12 3v12m-4-4 4 4 4-4"/>
    </>}
  </svg>
}
