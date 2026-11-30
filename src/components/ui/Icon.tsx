import type React from 'react'
const iconFiles = import.meta.glob<string>(
  '../../../node_modules/lets-icons/icons/{add,arrow-down,arrow-left,arrow-right,arrow-right-long,arrow-top,bell,blood-add,book,book-check,book-open,bookmark,calendar,camera,chart,chart-alt,chat,check-ring,check-ring-round,chemistry,chield,chield-check,close-ring,close-round,copy,download,doughnut-chart,e-mail,edit,external,eye,file,file-dock,filter,fire,flash,flask,flag,folder,folder-up,group,group-share,hide-eye,home,info,key,lightning,lock,menu,molecule,moon,move,notebook,pie-chart,question,refresh,refresh-2,remove,save,search,setting-line,sound-max,sound-mute,sort,star,stat,status-list,stethoscope,sun,target,time,time-progress,trash,trophy,unlock,upload,user}.svg',
  { eager: true, import: 'default', query: '?raw' },
)

const icons = {
  logo: 'book',
  dashboard: 'chart',
  reviewer: 'notebook',
  practice: 'book-check',
  mock: 'time-progress',
  analytics: 'chart-alt',
  settings: 'setting-line',
  logout: 'arrow-left',
  login: 'arrow-right',
  user: 'user',
  users: 'group',
  mail: 'e-mail',
  lock: 'lock',
  eye: 'eye',
  'eye-off': 'hide-eye',
  check: 'check-ring',
  x: 'close-round',
  'chevron-left': 'arrow-left',
  'chevron-right': 'arrow-right',
  'chevron-down': 'arrow-down',
  'chevron-up': 'arrow-top',
  'chevron-up-down': 'sort',
  plus: 'add',
  minus: 'remove',
  search: 'search',
  filter: 'filter',
  download: 'download',
  upload: 'upload',
  folder: 'folder',
  'folder-input': 'folder-up',
  'file-text': 'file-dock',
  'file-pdf': 'file',
  camera: 'camera',
  image: 'camera',
  'book-open': 'book-open',
  'book-open-text': 'notebook',
  brain: 'molecule',
  lightbulb: 'flash',
  timer: 'time-progress',
  target: 'target',
  'trending-up': 'chart',
  'alert-triangle': 'info',
  'alert-circle': 'info',
  info: 'info',
  'help-circle': 'question',
  'refresh-cw': 'refresh',
  'rotate-ccw': 'refresh-2',
  'arrow-right': 'arrow-right',
  'arrow-left': 'arrow-left',
  'arrow-down': 'arrow-down',
  'arrow-up-right': 'arrow-right-long',
  home: 'home',
  menu: 'menu',
  sun: 'sun',
  moon: 'moon',
  bell: 'bell',
  'bell-off': 'sound-mute',
  trophy: 'trophy',
  podium: 'trophy',
  medal: 'star',
  star: 'star',
  flag: 'flag',
  clock: 'time',
  calendar: 'calendar',
  'bar-chart': 'chart',
  'pie-chart': 'doughnut-chart',
  activity: 'chart',
  zap: 'lightning',
  sparkles: 'flash',
  shield: 'chield',
  key: 'key',
  unlock: 'unlock',
  edit: 'edit',
  trash: 'trash',
  copy: 'copy',
  share: 'group-share',
  'external-link': 'external',
  move: 'move',
  'radio-on': 'check-ring-round',
  'radio-off': 'close-round',
  'check-circle': 'check-ring-round',
  'x-circle': 'close-ring',
  loader: 'refresh',
  save: 'save',
  comment: 'chat',
  'volume-2': 'sound-max',
  'volume-x': 'sound-mute',
  flame: 'fire',
  bookmark: 'bookmark',
  'clipboard-list': 'status-list',
  'clipboard-check': 'book-check',
  'list-checks': 'status-list',
  calculator: 'stat',
  'graduation-cap': 'book',
  pill: 'flask',
  flask: 'flask',
  leaf: 'chemistry',
  stethoscope: 'stethoscope',
  microscope: 'chemistry',
  'heart-pulse': 'blood-add',
  'shield-check': 'chield-check',
} as const

export type IconName = keyof typeof icons

const iconMarkup = new Map<string, string>(
  Object.entries(iconFiles).map(([path, markup]) => [
    path.slice(path.lastIndexOf('/') + 1, -4),
    markup,
  ] as const),
)

export interface IconProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> {
  name: IconName
  size?: number | string
  strokeWidth?: number | string
}

export function Icon({ name, size = 20, strokeWidth = 1.8, className = '', ...props }: IconProps) {
  const resolvedClassName = `${className}${name === 'loader' ? ' spin' : ''}`.trim()
  const ariaHidden = props['aria-hidden'] ?? !props['aria-label']
  const svg = iconMarkup.get(icons[name])

  if (!svg) throw new Error(`Lets Icons asset not found: ${icons[name]}`)

  return (
    <span
      {...props}
      className={resolvedClassName}
      aria-hidden={ariaHidden}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        verticalAlign: 'middle',
        width: size,
        height: size,
        strokeWidth,
        ...props.style,
      }}
      dangerouslySetInnerHTML={{
        __html: svg.replace(
          '<svg',
          '<svg aria-hidden="true" focusable="false" style="display:block;width:100%;height:100%"',
        ),
      }}
    />
  )
}

export default Icon
