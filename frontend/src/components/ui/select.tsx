import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from './utils'

export type SelectOption = { value: string; label: string }

export function VeroSelect({
  value,
  onChange,
  options,
  label,
  placeholder,
  allLabel,
  disabled,
  variant = 'field',
  mono = false,
  className,
}: {
  value: string
  onChange: (value: string) => void
  options: SelectOption[] | Record<string, string>
  label: string
  placeholder?: string
  allLabel?: string
  disabled?: boolean
  variant?: 'pill' | 'field' | 'compact'
  mono?: boolean
  className?: string
}) {
  const listId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState<{ top: number; left: number; width: number } | null>(null)
  const [focusedIndex, setFocusedIndex] = useState(0)

  const items = useMemo<SelectOption[]>(() => {
    const normalized: SelectOption[] = Array.isArray(options)
      ? options
      : Object.entries(options).map(([v, l]) => ({ value: v, label: l }))
    return allLabel !== undefined ? [{ value: '', label: allLabel }, ...normalized] : normalized
  }, [options, allLabel])

  const selected = items.find((item) => item.value === value)
  const display = selected?.label ?? placeholder ?? allLabel ?? label

  useEffect(() => {
    if (!open) return
    const updatePosition = () => {
      const el = triggerRef.current
      if (!el) return
      const box = el.getBoundingClientRect()
      const menuHeight = Math.min(260, items.length * 36 + 12)
      const spaceBelow = window.innerHeight - box.bottom
      const top =
        spaceBelow < menuHeight && box.top > menuHeight
          ? Math.max(8, box.top - menuHeight - 6)
          : box.bottom + 6
      const width = Math.max(box.width, 148)
      const left = Math.min(Math.max(8, box.left), window.innerWidth - width - 8)
      setRect({ top, left, width })
    }
    updatePosition()

    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, items.length])

  const toggleOpen = () => {
    if (disabled) return
    setOpen((prev) => {
      const next = !prev
      if (next) {
        const idx = items.findIndex((i) => i.value === value)
        setFocusedIndex(idx >= 0 ? idx : 0)
      }
      return next
    })
  }

  const triggerStyles =
    variant === 'pill'
      ? cn(
          'h-8 rounded-full px-3 text-xs font-medium',
          value
            ? 'bg-[#EAF2FF] text-[#1677FF] border border-[#1677FF]/20'
            : 'bg-[#F4F6FA] text-slate-700 hover:bg-slate-200/70 border border-transparent',
        )
      : variant === 'compact'
        ? 'h-8 rounded-xl bg-white border border-slate-200 hover:border-slate-300 px-2.5 text-xs text-slate-700'
        : 'h-9 w-full rounded-xl bg-white border border-slate-200 hover:border-slate-300 px-3 text-[13px] text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.02)]'

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={toggleOpen}
        onKeyDown={(e) => {
          if (disabled) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) {
              toggleOpen()
            } else {
              setFocusedIndex((prev) =>
                e.key === 'ArrowDown'
                  ? (prev + 1) % items.length
                  : (prev - 1 + items.length) % items.length,
              )
            }
          } else if (e.key === 'Enter' && open && items[focusedIndex]) {
            e.preventDefault()
            onChange(items[focusedIndex].value)
            setOpen(false)
          }
        }}
        className={cn(
          'inline-flex items-center justify-between gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1677FF]/30 disabled:cursor-not-allowed disabled:opacity-55',
          triggerStyles,
          mono && 'font-mono text-xs',
          className,
        )}
      >
        <span className="truncate">{display}</span>
        <ChevronDown
          size={14}
          className={cn('shrink-0 text-slate-400 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={label}
            style={{ top: rect.top, left: rect.left, minWidth: rect.width }}
            className="fixed z-[70] max-h-[260px] overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-[0_14px_36px_rgba(15,23,42,0.14)]"
          >
            {items.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-400">暂无可选项</div>
            ) : (
              items.map((item, idx) => {
                const isSelected = item.value === value
                return (
                  <button
                    key={item.value + '::' + idx}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setFocusedIndex(idx)}
                    onClick={() => {
                      onChange(item.value)
                      setOpen(false)
                      triggerRef.current?.focus()
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                      isSelected
                        ? 'bg-[#EAF2FF] font-medium text-[#1677FF]'
                        : idx === focusedIndex
                          ? 'bg-slate-100 text-slate-900'
                          : 'text-slate-700 hover:bg-slate-100',
                      mono && 'font-mono',
                    )}
                  >
                    <span className="truncate">{item.label}</span>
                    {isSelected && <Check size={13} className="shrink-0 text-[#1677FF]" />}
                  </button>
                )
              })
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
