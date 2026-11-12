import { useState, type FormEvent } from 'react'

type Report = {
  stock: {
    productCode: string
    productName: string
    locationCode: string
    itemCondition?: 'good' | 'damaged'
    quantity?: number
    goodQuantity?: number
    damagedQuantity?: number
    updatedAt?: string
  }[]
  orders?: {
    id: number
    orderType: 'incoming' | 'outgoing'
    status: 'new' | 'processing' | 'completed' | 'cancelled'
    partnerName: string
    createdAt: string
    createdBy: string | null
    items: {
      productCode: string
      productName: string
      locationCode: string
      quantity: number
      unitPrice: number | string
    }[]
  }[]
  movements?: {
    id: number
    movementType: 'placement' | 'transfer' | 'increase' | 'decrease'
    productCode: string
    productName: string
    fromLocationCode: string | null
    toLocationCode: string | null
    itemCondition: 'good' | 'damaged'
    quantity: number
    notes: string | null
    createdAt: string
    createdBy: string | null
  }[]
}

type MakeReportProps = {
  role?: 'admin' | 'worker' | 'sorter'
}

const statusLabels = {
  new: 'Jauns',
  processing: 'Procesā',
  completed: 'Pabeigts',
  cancelled: 'Atcelts',
}

const movementLabels = {
  placement: 'Izvietošana',
  transfer: 'Pārvietošana',
  increase: 'Atlikuma palielināšana',
  decrease: 'Atlikuma samazināšana',
}

function MakeReport({ role = 'worker' }: MakeReportProps) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [report, setReport] = useState<Report | null>(null)
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  async function generateReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    if (from && to && from > to) {
      setMessage('Sākuma datums nevar būt vēlāk par beigu datumu.')
      return
    }

    setIsLoading(true)

    try {
      const params = new URLSearchParams()
      if (from) params.set('from', from)
      if (to) params.set('to', to)

      const query = params.toString()
      const response = await fetch(
        `http://localhost:3000/${role === 'sorter' ? 'sorter' : 'worker'}/reports${query ? `?${query}` : ''}`,
        { credentials: 'include' },
      )
      const result: Report & { error?: string } = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Neizdevās izveidot pārskatu.')
        return
      }

      setReport(result)
    } catch {
      setMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <section className="report-page">
      <form className="product-form report-controls" onSubmit={generateReport}>
        <label>
          {role === 'sorter' ? 'Izmaiņas no' : 'Pasūtījumi no'}
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label>
          Līdz
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <button type="submit" disabled={isLoading}>
          {isLoading ? 'Veido pārskatu...' : 'Ģenerēt pārskatu'}
        </button>
        <button
          className="report-print-button"
          type="button"
          onClick={() => window.print()}
          disabled={!report}
        >
          Drukāt / saglabāt PDF
        </button>
      </form>

      {message && <p role="status">{message}</p>}

      {report && (
        <>
          <h2>Noliktavas atlikumi</h2>
          {report.stock.length === 0 ? (
            <p>Atlikumu ierakstu nav.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Kods</th>
                  <th>Prece</th>
                  <th>Lokācija</th>
                  <th>{role === 'sorter' ? 'Laba' : 'Stāvoklis'}</th>
                  <th>{role === 'sorter' ? 'Bojāta' : 'Daudzums'}</th>
                </tr>
              </thead>
              <tbody>
                {report.stock.map((item, index) => (
                  <tr key={`${item.productCode}-${item.locationCode}-${item.itemCondition ?? 'summary'}-${index}`}>
                    <td>{item.productCode}</td>
                    <td>{item.productName}</td>
                    <td>{item.locationCode}</td>
                    <td>
                      {role === 'sorter'
                        ? item.goodQuantity ?? 0
                        : item.itemCondition === 'good' ? 'Laba' : 'Bojāta'}
                    </td>
                    <td>
                      {role === 'sorter'
                        ? item.damagedQuantity ?? 0
                        : item.quantity ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {role === 'sorter' ? (
            <>
              <h2>Izvietojumu un izmaiņu vēsture</h2>
              {!report.movements?.length ? (
                <p>Izvēlētajā periodā izmaiņu nav.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Datums</th>
                      <th>Prece</th>
                      <th>Darbība</th>
                      <th>No lokācijas</th>
                      <th>Uz lokāciju</th>
                      <th>Stāvoklis</th>
                      <th>Daudzums</th>
                      <th>Iemesls</th>
                      <th>Veica</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.movements.map((movement) => (
                      <tr key={movement.id}>
                        <td>{new Date(movement.createdAt).toLocaleString('lv-LV')}</td>
                        <td>{movement.productCode} — {movement.productName}</td>
                        <td>{movementLabels[movement.movementType]}</td>
                        <td>{movement.fromLocationCode ?? '—'}</td>
                        <td>{movement.toLocationCode ?? '—'}</td>
                        <td>{movement.itemCondition === 'good' ? 'Laba' : 'Bojāta'}</td>
                        <td>{movement.quantity}</td>
                        <td>{movement.notes ?? '—'}</td>
                        <td>{movement.createdBy ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          ) : (
            <>
              <h2>Pasūtījumi</h2>
              {!report.orders?.length ? (
                <p>Izvēlētajā periodā pasūtījumu nav.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Nr.</th>
                      <th>Datums</th>
                      <th>Veids</th>
                      <th>Partneris</th>
                      <th>Preces</th>
                      <th>Statuss</th>
                      <th>Izveidoja</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.orders.map((order) => (
                      <tr key={order.id}>
                        <td>{order.id}</td>
                        <td>{new Date(order.createdAt).toLocaleString('lv-LV')}</td>
                        <td>{order.orderType === 'incoming' ? 'Saņemšana' : 'Nosūtīšana'}</td>
                        <td>{order.partnerName}</td>
                        <td>
                          {order.items
                            .map(
                              (item) =>
                                `${item.productCode} — ${item.productName} (${item.quantity}; ${item.locationCode})`,
                            )
                            .join(', ')}
                        </td>
                        <td>{statusLabels[order.status]}</td>
                        <td>{order.createdBy ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}

export default MakeReport