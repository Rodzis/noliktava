import { useEffect, useState, type FormEvent } from 'react'



type Product = {
  id: number
  code: string
  name: string
}

type Location = {
  id: number
  code: string
  description: string | null
}

type OrderType = 'incoming' | 'outgoing'

function PlaceOrder() {
  const [products, setProducts] = useState<Product[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [orderType, setOrderType] = useState<OrderType>('incoming')
  const [partnerName, setPartnerName] = useState('')
  const [productId, setProductId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState('Ielādē preces un lokācijas...')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    async function loadOptions() {
      try {
        const response = await fetch('http://localhost:3000/worker/order-options', {
          credentials: 'include',
        })
        const result: {
          error?: string
          products?: Product[]
          locations?: Location[]
        } = await response.json()

        if (!response.ok) {
          setMessage(result.error ?? 'Neizdevās ielādēt pasūtījuma datus.')
          return
        }

        setProducts(result.products ?? [])
        setLocations(result.locations ?? [])
        setMessage('')
      } catch {
        setMessage('Neizdevās savienoties ar serveri.')
      } finally {
        setIsLoading(false)
      }
    }

    void loadOptions()
  }, [])

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const parsedProductId = Number(productId)
    const parsedLocationId = Number(locationId)
    const parsedQuantity = Number(quantity)

    if (
      !Number.isInteger(parsedProductId) ||
      !Number.isInteger(parsedLocationId) ||
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1
    ) {
      setMessage('Izvēlies preci un lokāciju, un ievadi derīgu daudzumu.')
      return
    }

    setIsSaving(true)

    try {
      const response = await fetch('http://localhost:3000/worker/orders', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderType,
          partnerName,
          notes,
          items: [{
            productId: parsedProductId,
            locationId: parsedLocationId,
            quantity: parsedQuantity,
          }],
        }),
      })
      const result: { error?: string; orderId?: number } = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Neizdevās izveidot pasūtījumu.')
        return
      }

      setMessage(`Pasūtījums #${result.orderId} izveidots.`)
      setPartnerName('')
      setNotes('')
      setQuantity('1')
    } catch {
      setMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="product-form-section">
      {message && <p role="status">{message}</p>}

      {!isLoading && (
        <form className="product-form" onSubmit={submitOrder}>
          <label>
            Pasūtījuma veids
            <select
              value={orderType}
              onChange={(event) => setOrderType(event.target.value as OrderType)}
            >
              <option value="incoming">Saņemšana no piegādātāja</option>
              <option value="outgoing">Nosūtīšana klientam</option>
            </select>
          </label>

          <label>
            Piegādātājs vai klients
            <input
              value={partnerName}
              onChange={(event) => setPartnerName(event.target.value)}
              maxLength={150}
              required
            />
          </label>

          <label>
            Prece
            <select
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
              required
            >
              <option value="">Izvēlies preci</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.code} — {product.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Lokācija
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              required
            >
              <option value="">Izvēlies lokāciju</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.code}
                  {location.description ? ` — ${location.description}` : ''}
                </option>
              ))}
            </select>
          </label>

          <label>
            Daudzums
            <input
              type="number"
              min={1}
              step={1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              required
            />
          </label>

          <label>
            Piezīmes
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
            />
          </label>

          <button
            type="submit"
            disabled={
              isSaving ||
              products.length === 0 ||
              locations.length === 0
            }
          >
            {isSaving ? 'Saglabā...' : 'Izveidot pasūtījumu'}
          </button>
        </form>
      )}
    </section>
  )
}

export default PlaceOrder