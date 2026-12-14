import DotOrb from '../components/DotOrb'
import './skeleton.css'

export default function PageSkeleton({ label, fullPage = false }: { label: string; fullPage?: boolean }) {
  return (
    <div className={`workspace-skeleton${fullPage ? ' workspace-skeleton--full' : ''}`} role="status" aria-busy="true" aria-label={label}>
      <div className="workspace-skeleton__orb"><DotOrb energy={0.3} /></div>
      <span>{label}</span>
    </div>
  )
}
