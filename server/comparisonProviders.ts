import { sdgProviders } from './sdgProvider.ts'
import { whoLifeProvider } from './whoProvider.ts'
import { uisProviders } from './uisProvider.ts'
import { pacificProvider } from './pacificProvider.ts'
import { nationalProviders } from './nationalProviders.ts'
import { taiwanProviders } from './taiwanProvider.ts'
import { eurostatLifeProviders } from './eurostatProvider.ts'
import { jerseyProviders } from './jerseyProvider.ts'

export const comparisonProviders = [
  ...sdgProviders, whoLifeProvider, ...uisProviders, pacificProvider,
  ...nationalProviders, ...taiwanProviders, ...eurostatLifeProviders, ...jerseyProviders,
]
