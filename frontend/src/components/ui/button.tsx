import type { ButtonHTMLAttributes } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cn } from './utils'

type ButtonVariant = 'default' | 'secondary' | 'outline' | 'soft' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'icon'

const variantStyles: Record<ButtonVariant, string> = {
  default:
    'bg-[#1677FF] text-white shadow-[0_4px_12px_rgba(22,119,255,0.26)] hover:bg-[#0958D9] active:scale-[0.99]',
  secondary: 'bg-[#F4F6FA] text-slate-700 hover:bg-slate-200/75 border border-slate-200/70',
  outline: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
  soft: 'bg-[#EAF2FF] text-[#1677FF] hover:bg-[#dbeafe]',
  ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger: 'bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200/60',
}

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs rounded-full gap-1.5',
  md: 'h-9 px-4 text-[13px] rounded-full gap-1.5',
  icon: 'h-9 w-9 p-0 rounded-full',
}

export function Button({
  asChild = false,
  variant = 'default',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean
  variant?: ButtonVariant
  size?: ButtonSize
}) {
  const Comp = asChild ? Slot : 'button'
  return (
    <Comp
      className={cn(
        'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1677FF]/35 disabled:pointer-events-none disabled:opacity-45',
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
      {...props}
    />
  )
}
