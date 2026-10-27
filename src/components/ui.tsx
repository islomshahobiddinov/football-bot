"use client";

import { Loader2, Search, Settings, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl bg-section p-4 ${className}`}>{children}</section>
  );
}

/** Sahifa sarlavhasi; o'ng tomonda ixtiyoriy amal va sozlamalar tugmasi (pastki menyuda yo'q). */
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  const pathname = usePathname();
  return (
    <header className="flex items-center justify-between gap-3 pb-1">
      <div className="min-w-0">
        <h1 className="truncate text-xl font-semibold">{title}</h1>
        {subtitle && <p className="text-sm text-hint">{subtitle}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {action}
        {pathname !== "/settings" && (
          <Link
            href="/settings"
            aria-label="Sozlamalar"
            title="Sozlamalar"
            className="inline-flex size-9 items-center justify-center rounded-lg text-hint transition-opacity active:opacity-60"
          >
            <Settings className="size-5" strokeWidth={1.75} aria-hidden />
          </Link>
        )}
      </div>
    </header>
  );
}

/** Bo'lim ichidagi sahifalar orasida almashtirgich (masalan, O'yinlar | Jadval). */
export function RouteTabs({ tabs }: { tabs: readonly { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="grid grid-flow-col auto-cols-fr gap-1 rounded-lg bg-line/70 p-1">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            replace
            aria-current={active ? "page" : undefined}
            className={`flex h-8 items-center justify-center rounded-md text-sm font-medium transition-colors ${
              active ? "bg-section text-fg shadow-sm" : "text-hint"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Futbol bo'limi: O'yinlar | Jadval. */
export function FootballTabs() {
  return (
    <RouteTabs
      tabs={[
        { href: "/", label: "O'yinlar" },
        { href: "/table", label: "Jadval" },
      ]}
    />
  );
}

/** Bo'lim sarlavhasi: chapda nom va son, o'ngda ixtiyoriy amal. */
export function SectionTitle({
  children,
  count,
  action,
}: {
  children: ReactNode;
  count?: number;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3 px-1">
      <h2 className="text-sm font-medium text-hint">
        {children}
        {count !== undefined && <span className="ml-1.5 tabular-nums">{count}</span>}
      </h2>
      {action}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "success";
  loading?: boolean;
  size?: "md" | "lg" | "sm";
  icon?: LucideIcon;
};

export function Button({
  variant = "primary",
  size = "md",
  loading,
  disabled,
  icon: Icon,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  const variants = {
    primary: "bg-accent text-accent-fg",
    success: "bg-success text-white",
    secondary: "bg-line/70 text-fg",
    danger: "text-danger",
    ghost: "text-hint",
  };
  const sizes = {
    sm: "h-8 px-3 text-sm gap-1.5",
    md: "h-10 px-4 text-[15px] gap-2",
    lg: "h-12 px-5 text-base gap-2",
  };
  const iconSize = size === "sm" ? "size-4" : "size-[18px]";
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-lg font-medium transition-opacity active:opacity-70 disabled:opacity-40 ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className={`${iconSize} animate-spin`} aria-hidden />
      ) : (
        Icon && <Icon className={iconSize} strokeWidth={2} aria-hidden />
      )}
      {children}
    </button>
  );
}

/** Faqat ikonkadan iborat tugma. */
export function IconButton({
  icon: Icon,
  label,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-hint transition-opacity active:opacity-60 disabled:opacity-40 ${className}`}
      {...rest}
    >
      <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
    </button>
  );
}

const inputClass =
  "h-11 w-full rounded-lg border border-line bg-transparent px-3 text-fg outline-none transition-colors placeholder:text-hint/50 focus:border-hint";

export function Field({
  label,
  hint,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-hint">{label}</span>
      <input className={inputClass} {...rest} />
      {hint && <span className="mt-1 block text-xs text-hint">{hint}</span>}
    </label>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-hint"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${inputClass} border-transparent bg-section pl-9`}
      />
    </div>
  );
}


export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="text-sm text-danger">{children}</p>;
}

export function Spinner() {
  return (
    <div className="flex justify-center py-12">
      <Loader2 className="size-6 animate-spin text-hint" aria-label="Yuklanmoqda" />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-6 py-10 text-center text-sm text-hint">{children}</p>;
}


export function TextArea({
  label,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-hint">{label}</span>
      <textarea
        className="min-h-20 w-full rounded-lg border border-line bg-transparent px-3 py-2.5 text-fg outline-none transition-colors placeholder:text-hint/50 focus:border-hint"
        {...rest}
      />
    </label>
  );
}

/** Bir nechta variantdan birini tanlash (tugmalar qatori). */
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={o.value === value}
          className={`h-8 rounded-full border px-3 text-sm transition-colors ${
            o.value === value
              ? "border-accent bg-accent text-accent-fg"
              : "border-line text-fg active:bg-line/60"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Bo'limlar orasida almashtirgich. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid grid-flow-col auto-cols-fr gap-1 rounded-lg bg-line/70 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={o.value === value}
          className={`h-8 rounded-md text-sm font-medium transition-colors ${
            o.value === value ? "bg-section text-fg shadow-sm" : "text-hint"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
