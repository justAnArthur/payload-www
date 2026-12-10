import type { GuideStepsProps } from '../types'

export const Steps = ({ steps }: GuideStepsProps) => (
  <ol className="m-0 flex list-none flex-col gap-3 p-0">
    {steps.map((step, index) => (
      <li className="relative flex gap-3" key={index}>
        <span aria-hidden className="mt-[2px] grid size-6 shrink-0 place-items-center rounded-full bg-modo-brand text-[12px] font-semibold tabular-nums leading-none text-white">
          {index + 1}
        </span>
        <div className="min-w-0 pt-[1px]">{step}</div>
      </li>
    ))}
  </ol>
)
