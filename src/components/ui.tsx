import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'

export type ButtonActionStatus = 'idle' | 'pending' | 'success'

export function PencilIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={`h-4 w-4 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path
        d="M12.5 4.5 15.5 7.5M4 16l.8-3.2L13.6 4a1.6 1.6 0 0 1 2.3 0l.1.1a1.6 1.6 0 0 1 0 2.3L7.2 15.2 4 16Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function SpinnerIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={`h-4 w-4 shrink-0 animate-spin ${className}`}
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path
        d="M17 10a7 7 0 0 0-7-7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function CheckIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={`h-4 w-4 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path
        d="M4.5 10.5 8 14l7.5-8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function isPromise(value: unknown): value is Promise<unknown> {
  return typeof value === 'object' && value != null && 'then' in value
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-6">{children}</div>
}

export function Card({
  children,
  className = '',
  style,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      className={`rounded-2xl border border-line bg-panel p-4 sm:p-5 ${className}`}
      style={style}
    >
      {children}
    </div>
  )
}

export function Button({
  children,
  variant = 'primary',
  className = '',
  status,
  onClick,
  disabled,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  variant?: 'primary' | 'ghost' | 'danger'
  /** When set, the button shows spinner/check from this instead of the click promise. */
  status?: ButtonActionStatus
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void | Promise<void>
}) {
  const [autoStatus, setAutoStatus] = useState<ButtonActionStatus>('idle')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const actionStatus = status ?? autoStatus
  const pending = actionStatus === 'pending'
  const styles =
    variant === 'primary'
      ? 'bg-lime text-accent-contrast hover:brightness-95'
      : variant === 'danger'
        ? 'bg-red-900/40 text-red-200 hover:bg-red-900/60'
        : 'border border-line bg-transparent text-muted hover:text-white hover:border-muted'

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    const result = onClick?.(event)
    if (status != null || !isPromise(result)) return
    setAutoStatus('pending')
    try {
      await result
      if (mounted.current) setAutoStatus('success')
    } catch {
      if (mounted.current) setAutoStatus('idle')
    }
  }

  return (
    <button
      {...props}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 ${styles} ${className}`}
      disabled={disabled || pending}
      aria-busy={pending}
      onClick={(event) => void handleClick(event)}
    >
      {pending ? <SpinnerIcon /> : null}
      {actionStatus === 'success' ? (
        <CheckIcon className={variant === 'primary' ? undefined : 'text-lime'} />
      ) : null}
      {children}
    </button>
  )
}

export function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
      {children}
    </label>
  )
}

/**
 * Destructive action that asks for a second click before firing. Inline buttons
 * are used instead of window.confirm because browsers can suppress repeated
 * native dialogs, which silently turns the guard off.
 */
export function ConfirmButton({
  onConfirm,
  children,
  confirmLabel = 'Confirm',
  question,
  className = '',
  disabled = false,
}: {
  onConfirm: () => void | Promise<void>
  children: ReactNode
  confirmLabel?: string
  question?: string
  className?: string
  disabled?: boolean
}) {
  const [asking, setAsking] = useState(false)

  if (!asking) {
    return (
      <Button
        type="button"
        variant="danger"
        className={className}
        disabled={disabled}
        onClick={() => setAsking(true)}
      >
        {children}
      </Button>
    )
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {question ? <span className="text-xs text-muted">{question}</span> : null}
      <Button
        type="button"
        variant="danger"
        className={className}
        disabled={disabled}
        onClick={() => {
          const result = onConfirm()
          if (!isPromise(result)) {
            setAsking(false)
            return
          }
          return result.then(() => setAsking(false))
        }}
      >
        {confirmLabel}
      </Button>
      <Button type="button" variant="ghost" className={className} onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </span>
  )
}

/** Text-link flavoured counterpart to ConfirmButton for dense lists and grids. */
export function ConfirmLink({
  onConfirm,
  children,
  confirmLabel = 'Confirm',
  className = '',
}: {
  onConfirm: () => void | Promise<void>
  children: ReactNode
  confirmLabel?: string
  className?: string
}) {
  const [asking, setAsking] = useState(false)
  const [status, setStatus] = useState<ButtonActionStatus>('idle')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  if (!asking) {
    return (
      <button type="button" className={className} onClick={() => setAsking(true)}>
        {children}
      </button>
    )
  }

  const run = async () => {
    const result = onConfirm()
    if (!isPromise(result)) {
      setAsking(false)
      return
    }
    setStatus('pending')
    try {
      await result
      if (mounted.current) setAsking(false)
    } catch {
      if (mounted.current) setStatus('idle')
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={status === 'pending'}
        aria-busy={status === 'pending'}
        className={`inline-flex items-center gap-1.5 ${className}`}
        onClick={() => void run()}
      >
        {status === 'pending' ? <SpinnerIcon className="h-3.5 w-3.5" /> : null}
        {confirmLabel}
      </button>
      <button
        type="button"
        className={`${className} text-muted`}
        disabled={status === 'pending'}
        onClick={() => setAsking(false)}
      >
        Cancel
      </button>
    </span>
  )
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`min-h-11 w-full min-w-0 rounded-xl border border-line bg-ink px-3 py-2.5 text-base outline-none focus:border-lime sm:text-sm ${props.className ?? ''}`}
    />
  )
}

/**
 * Native date field that opens its calendar from anywhere in the input, not
 * just the small indicator icon. showPicker needs user activation, so the throw
 * is ignored and typing still works when the browser refuses.
 */
export function DateInput({
  className = '',
  onClick,
  onFocus,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const openPicker = (input: HTMLInputElement & { showPicker?: () => void }) => {
    try {
      input.showPicker?.()
    } catch {
      // Ignored: browser declined to open the picker.
    }
  }
  return (
    <TextInput
      {...props}
      type="date"
      className={`cursor-pointer [color-scheme:dark] ${className}`}
      onClick={(event) => {
        openPicker(event.currentTarget)
        onClick?.(event)
      }}
      onFocus={(event) => {
        openPicker(event.currentTarget)
        onFocus?.(event)
      }}
    />
  )
}

export function NumericTextInput({
  value,
  onChange,
  onBlur,
  onFocus,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const externalValue = value == null ? '' : String(value)
  const [draft, setDraft] = useState(externalValue)
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setDraft(externalValue)
  }, [externalValue])

  return (
    <TextInput
      {...props}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={draft}
      onFocus={(event) => {
        focused.current = true
        onFocus?.(event)
      }}
      onChange={(event) => {
        if (!/^\d*$/.test(event.target.value)) return
        setDraft(event.target.value)
        onChange?.(event)
      }}
      onBlur={(event) => {
        focused.current = false
        const normalized = event.target.value
          ? String(Number(event.target.value))
          : ''
        setDraft(normalized)
        onBlur?.(event)
      }}
    />
  )
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`min-h-11 w-full min-w-0 rounded-xl border border-line bg-ink px-3 py-2.5 text-base outline-none focus:border-lime sm:text-sm ${props.className ?? ''}`}
    />
  )
}

export function SyncStatusBadge({
  matchesTemplate,
  label = 'template',
}: {
  matchesTemplate: boolean
  label?: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        matchesTemplate
          ? 'border-lime/40 bg-lime/10 text-lime'
          : 'border-line bg-ink text-muted'
      }`}
    >
      {matchesTemplate ? `Matches ${label}` : 'Edited'}
    </span>
  )
}

export function TextArea({
  autoGrow = false,
  className = '',
  onInput,
  rows,
  value,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { autoGrow?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = useCallback(() => {
    const el = ref.current
    if (!el || !autoGrow) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [autoGrow])

  useLayoutEffect(() => {
    fit()
  }, [fit, value])

  return (
    <textarea
      {...props}
      ref={ref}
      value={value}
      rows={rows ?? (autoGrow ? 1 : undefined)}
      onInput={(event) => {
        fit()
        onInput?.(event)
      }}
      className={`w-full min-w-0 rounded-xl border border-line bg-ink px-3 py-2.5 text-base outline-none focus:border-lime sm:text-sm ${
        autoGrow ? 'min-h-11 resize-y overflow-hidden' : ''
      } ${className}`}
    />
  )
}
