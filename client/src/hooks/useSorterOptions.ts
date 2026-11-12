import { useEffect, useState } from 'react'

export type SorterProduct = {
  id: number
  code: string
  name: string
}

export type SorterLocation = {
  id: number
  code: string
  description: string | null
}

type OptionsResponse = {
  error?: string
  products?: SorterProduct[]
  locations?: SorterLocation[]
}

export function useSorterOptions() {
  const [products, setProducts] = useState<SorterProduct[]>([])
  const [locations, setLocations] = useState<SorterLocation[]>([])
  const [message, setMessage] = useState('Ielādē preces un lokācijas...')
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let isCurrent = true

    async function loadOptions() {
      try {
        const response = await fetch('http://localhost:3000/sorter/options', {
          credentials: 'include',
        })
        const result: OptionsResponse = await response.json()

        if (!response.ok) {
          if (isCurrent) {
            setMessage(result.error ?? 'Neizdevās ielādēt preces un lokācijas.')
          }
          return
        }

        if (isCurrent) {
          setProducts(result.products ?? [])
          setLocations(result.locations ?? [])
          setMessage('')
        }
      } catch {
        if (isCurrent) {
          setMessage('Neizdevās savienoties ar serveri.')
        }
      } finally {
        if (isCurrent) {
          setIsLoading(false)
        }
      }
    }

    void loadOptions()
    return () => {
      isCurrent = false
    }
  }, [])

  return { products, locations, message, isLoading }
}
