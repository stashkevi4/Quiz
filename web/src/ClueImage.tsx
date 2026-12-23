import { useState, type ReactNode } from 'react'
import { CircleHelp, Heart, MessageCircle, Repeat2, Send, X, ZoomIn } from 'lucide-react'

// Each original 16:9 poster puts the title in a different place (top, right, bottom, left).
const titleInsets: Record<string, string> = {
  '/pictures/poster-a.jpg': '49% 10% 41% 69%',
  '/pictures/poster-b.jpg': '59% 0 0 0',
  '/pictures/poster-c.jpg': '18% 53% 55% 3%',
  '/pictures/poster-d.jpg': '67% 26% 20% 24%',
  '/pictures/poster-e.jpg': '62% 2% 10% 2%',
}

// The grey strips are already present in the screenshots. Position the supplied
// replies over those strips only after the host finishes the question.
const threadShots: Record<
  string,
  { alt: string; ratio: number; inset?: string; size?: string; fullRatio?: number; stats?: string[] }
> = {
  '/pictures/thread-a.png': {
    alt: 'Борітеся — поборете',
    ratio: 1080 / 974,
    stats: ['24,3 тис.', '115', '32', '293'],
  },
  '/pictures/thread-b.png': {
    alt: 'Після якої фрази ви розумієте, що у людини немає грошей?',
    ratio: 616 / 544,
    inset: '79% 2% 12% 16%',
    size: '4.7cqw',
  },
  '/pictures/thread-c.png': {
    alt: 'Як технічно дізнатися розмір ноги дівчини? Щоб подарувати їй туфлі Jimmy Choo і не спалитися.',
    ratio: 648 / 522,
    inset: '79% 2% 12.5% 13.5%',
    size: '3.65cqw',
  },
  '/pictures/thread-d.png': {
    alt: 'Мій пес всрався в магазині.',
    ratio: 526 / 370,
    inset: '76% 1.7% 10% 12%',
    size: '4.6cqw',
  },
  '/pictures/thread-f.png': {
    alt: 'Яку найбільшу херню ви зробили в дитинстві, за яку батьки досі вам згадують? Я в 6 років винесла з хати бабині 300$ і роздала дітям. Перебийте.',
    ratio: 1080 / (778 + 299),
    fullRatio: 1080 / (778 + 872),
    stats: ['8,9 тис.', '62', '1', '1,4 тис.'],
  },
  '/pictures/thread-e.png': {
    alt: 'Дівчата, ідеальний подарунок для вашого хлопця — туалет з адаптивним шумопоглинанням. На фото унітаз із сидінням у формі навушників Bose.',
    ratio: 402 / 566,
    inset: '87.5% 0 7% 14%',
    size: '4.1cqw',
  },
}

function ThreadImage({ src, reply }: { src: string; reply?: string }) {
  const shot = threadShots[src]
  const ratio = reply ? (shot.fullRatio ?? shot.ratio) : shot.ratio
  const content = (
    <>
      <img src={src} alt={shot.alt} draggable={false} />
      {shot.inset ? (
        reply && (
          <span className="thread-reply" style={{ inset: shot.inset, fontSize: shot.size }}>
            {reply}
          </span>
        )
      ) : reply ? (
        <img
          src={src.replace('.png', '-reply.png')}
          alt={src.endsWith('thread-a.png') ? 'Укрзалізниця. ' + reply : 'Повний коментар. ' + reply}
          draggable={false}
        />
      ) : (
        <div className="thread-mask" aria-label="Автор і відповідь приховані">
          <div>
            <Heart />
            {shot.stats?.[0]}
            <MessageCircle />
            {shot.stats?.[1]}
            <Repeat2 />
            {shot.stats?.[2]}
            <Send />
            {shot.stats?.[3]}
          </div>
        </div>
      )}
    </>
  )
  return (
    <div
      className="thread-shot"
      style={{
        aspectRatio: ratio,
        width: 'min(100%, calc(var(--shot-height) * ' + ratio + '))',
      }}
    >
      <Zoomable ratio={ratio} kind="допис">
        {content}
      </Zoomable>
    </div>
  )
}

function Zoomable({
  ratio,
  kind,
  children,
}: {
  ratio: number
  kind: 'допис' | 'постер'
  children: ReactNode
}) {
  const [zoomed, setZoomed] = useState(false)
  return (
    <>
      {children}
      <button
        type="button"
        className="image-zoom"
        aria-label={'Збільшити ' + kind}
        onClick={() => setZoomed(true)}
      >
        <ZoomIn />
      </button>
      {zoomed && (
        <dialog
          className="image-large"
          aria-label={kind === 'допис' ? 'Допис у Threads' : 'Постер пісні'}
          ref={(el) => {
            if (el && !el.open) el.showModal()
          }}
          style={{ width: 'min(96vw, ' + 86 * ratio + 'svh)' }}
          onClick={(e) => e.currentTarget.close()}
          onClose={() => setZoomed(false)}
        >
          {children}
          <button type="button" aria-label={'Зменшити ' + kind}>
            <X />
          </button>
        </dialog>
      )}
    </>
  )
}

export function ClueImage({
  src,
  revealed = false,
  answer,
}: {
  src: string
  revealed?: boolean
  answer?: string
}) {
  if (threadShots[src])
    return <ThreadImage src={src} reply={revealed ? answer?.replace(/^[АБВГ]\.\s*/, '') : undefined} />
  if (src.startsWith('/pictures/lyrics-')) {
    return (
      <div className="clue-poster lyrics-art">
        <Zoomable ratio={16 / 9} kind="постер">
          <img src={src} alt="Ілюстрація за текстом пісні" draggable={false} />
        </Zoomable>
      </div>
    )
  }
  const inset = titleInsets[src]
  if (!inset) return <img src={src} alt="Зображення до запитання" />
  return (
    <div className="clue-poster">
      <img src={src} alt="Постер пісні" draggable={false} />
      {!revealed && (
        <div className="title-cover" style={{ inset }} aria-hidden="true">
          <CircleHelp />
        </div>
      )}
    </div>
  )
}
