import type { GuideLayoutProps } from '../types'

export const Layout = ({ title, intro, toc, children }: GuideLayoutProps) => (
  <div className="mx-auto grid max-w-[1180px] gap-10 py-8 lg:grid-cols-[minmax(0,1fr)_240px]">
    <div className="min-w-0">
      <header className="mb-10 border-b border-modo-border pb-8">
        <h1 className="m-0 text-[34px] leading-[1.15] font-semibold tracking-[-0.02em] text-modo-foreground">{title}</h1>
        {intro && <p className="mb-0 mt-3 max-w-[62ch] text-[17px] leading-[1.6] text-modo-muted-foreground">{intro}</p>}
      </header>
      <div className="flex flex-col gap-16">{children}</div>
    </div>
    <aside className="hidden lg:block">
      <div className="sticky top-[calc(var(--app-header-height,56px)+24px)] max-h-[calc(100vh-var(--app-header-height,56px)-48px)] overflow-y-auto">
        {toc}
      </div>
    </aside>
  </div>
)
