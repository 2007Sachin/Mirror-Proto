import { lazy } from 'react'
import type { PracticeItem, TrackModule } from '../types'
import { problems } from './problems'
import { T, topics } from './topics'
import { conceptItems, conceptTopics } from './concepts/items'

import { joinLessonId } from './join/data'

export const joinLesson: PracticeItem = { id: joinLessonId, track: 'sql', topic: T.b5, level: 1, title: 'Fix a revenue report that counts orders twice', minutes: 5 }

export const trackModule: TrackModule = {
  track: 'sql',
  title: 'SQL',
  blurb: 'Write real queries against a small shop and signup database, from joins to funnels.',
  topics: [...topics, ...conceptTopics],
  items: [joinLesson, ...problems.map((p): PracticeItem => ({ id: p.id, track: 'sql', topic: p.topic, level: p.level, title: p.title, minutes: p.minutes })), ...conceptItems],
  Drill: lazy(() => import('./Drill')),
}
