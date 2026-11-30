export function NameConsent({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-3 rounded-xl border px-3 py-3 text-base">
      <input
        type="checkbox"
        className="mt-1 size-5 shrink-0 accent-primary"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>Ostatní členové kuchyně uvidí mé uživatelské jméno. E-mail neuvidí.</span>
    </label>
  )
}
