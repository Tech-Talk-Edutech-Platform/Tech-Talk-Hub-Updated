import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from '@react-pdf/renderer'
import logo from '../../assets/images/logo.png'
import {
  balanceOf,
  dateText,
  money,
  STATUS_TEXT,
  type BillingSettings,
  type Invoice,
  type InvoiceItem,
  type InvoicePayment,
} from './api'

const ink = '#0f172a'
const muted = '#64748b'
const line = '#e2e8f0'
const brand = '#4f46e5'

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, color: ink, fontFamily: 'Helvetica' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 28,
  },
  logo: { width: 56, height: 56, objectFit: 'contain' },
  business: { fontSize: 14, fontFamily: 'Helvetica-Bold', marginTop: 6 },
  title: {
    fontSize: 24,
    fontFamily: 'Helvetica-Bold',
    color: brand,
    textAlign: 'right',
  },
  meta: { textAlign: 'right', color: muted, marginTop: 4 },
  status: {
    alignSelf: 'flex-end',
    marginTop: 8,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
  },
  parties: { flexDirection: 'row', gap: 24, marginBottom: 24 },
  party: { flex: 1, padding: 12, backgroundColor: '#f8fafc', borderRadius: 8 },
  label: {
    fontSize: 8,
    color: muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  bold: { fontFamily: 'Helvetica-Bold' },
  tableHead: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: ink,
    paddingBottom: 6,
    fontFamily: 'Helvetica-Bold',
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: line,
    paddingVertical: 7,
  },
  colDesc: { flex: 1 },
  colQty: { width: 50, textAlign: 'right' },
  colPrice: { width: 90, textAlign: 'right' },
  colAmount: { width: 90, textAlign: 'right' },
  totals: { marginTop: 12, marginLeft: 'auto', width: 230 },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  dueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: ink,
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
  },
  section: { marginTop: 24 },
  footer: {
    position: 'absolute',
    bottom: 28,
    left: 40,
    right: 40,
    textAlign: 'center',
    color: muted,
    fontSize: 8,
  },
})

const STATUS_COLORS: Record<
  string,
  { backgroundColor: string; color: string }
> = {
  paid: { backgroundColor: '#ecfdf5', color: '#047857' },
  unpaid: { backgroundColor: '#fff1f2', color: '#be123c' },
  pending: { backgroundColor: '#fffbeb', color: '#b45309' },
  draft: { backgroundColor: '#f1f5f9', color: '#475569' },
  void: { backgroundColor: '#f1f5f9', color: '#94a3b8' },
}

export function InvoiceDocument({
  invoice,
  items,
  payments,
  settings,
}: {
  invoice: Invoice
  items: InvoiceItem[]
  payments: InvoicePayment[]
  settings: BillingSettings | null | undefined
}) {
  const currency = invoice.currency
  const due = balanceOf(invoice)
  return (
    <Document
      title={`Invoice ${invoice.invoice_number}`}
      author={settings?.business_name ?? 'Tech Talk Hub'}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Image src={logo} style={styles.logo} />
            <Text style={styles.business}>
              {settings?.business_name ?? 'Tech Talk Hub'}
            </Text>
          </View>
          <View>
            <Text style={styles.title}>INVOICE</Text>
            <Text style={styles.meta}>{invoice.invoice_number}</Text>
            <Text style={styles.meta}>
              Issued {dateText(invoice.issue_date)}
            </Text>
            <Text style={styles.meta}>Due {dateText(invoice.due_date)}</Text>
            <Text
              style={[
                styles.status,
                STATUS_COLORS[invoice.status] ?? STATUS_COLORS.draft,
              ]}
            >
              {(STATUS_TEXT[invoice.status] ?? invoice.status).toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={styles.parties}>
          <View style={styles.party}>
            <Text style={styles.label}>Billed to</Text>
            <Text style={styles.bold}>
              {invoice.parent_name ?? invoice.student_name}
            </Text>
            {invoice.parent_email ? <Text>{invoice.parent_email}</Text> : null}
            {invoice.parent_phone ? <Text>{invoice.parent_phone}</Text> : null}
          </View>
          <View style={styles.party}>
            <Text style={styles.label}>Student</Text>
            <Text style={styles.bold}>{invoice.student_name}</Text>
            {invoice.programme ? <Text>{invoice.programme}</Text> : null}
            {invoice.classes_included > 0 ? (
              <Text>{invoice.classes_included} classes</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.tableHead}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colQty}>Qty</Text>
          <Text style={styles.colPrice}>Unit price</Text>
          <Text style={styles.colAmount}>Amount</Text>
        </View>
        {items.map((item) => (
          <View key={item.id} style={styles.row} wrap={false}>
            <Text style={styles.colDesc}>{item.description}</Text>
            <Text style={styles.colQty}>{item.quantity}</Text>
            <Text style={styles.colPrice}>
              {money(item.unit_price, currency)}
            </Text>
            <Text style={styles.colAmount}>
              {money(item.amount ?? item.quantity * item.unit_price, currency)}
            </Text>
          </View>
        ))}

        <View style={styles.totals}>
          <View style={styles.totalRow}>
            <Text>Subtotal</Text>
            <Text>{money(invoice.subtotal, currency)}</Text>
          </View>
          {invoice.discount > 0 ? (
            <View style={styles.totalRow}>
              <Text>Discount</Text>
              <Text>-{money(invoice.discount, currency)}</Text>
            </View>
          ) : null}
          <View style={styles.totalRow}>
            <Text style={styles.bold}>Total</Text>
            <Text style={styles.bold}>{money(invoice.total, currency)}</Text>
          </View>
          {invoice.amount_paid > 0 ? (
            <View style={styles.totalRow}>
              <Text>Paid</Text>
              <Text>-{money(invoice.amount_paid, currency)}</Text>
            </View>
          ) : null}
          <View style={styles.dueRow}>
            <Text>Amount due</Text>
            <Text>{money(due, currency)}</Text>
          </View>
        </View>

        {payments.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.label}>Payments received</Text>
            {payments.map((payment) => (
              <Text key={payment.id}>
                {dateText(payment.paid_on)} · {money(payment.amount, currency)}{' '}
                · {payment.method.toUpperCase()}
                {payment.reference ? ` · Ref ${payment.reference}` : ''}
              </Text>
            ))}
          </View>
        ) : null}

        {due > 0 &&
        invoice.status !== 'void' &&
        settings?.payment_instructions ? (
          <View style={styles.section}>
            <Text style={styles.label}>How to pay</Text>
            <Text>{settings.payment_instructions}</Text>
            <Text style={{ marginTop: 4, color: muted }}>
              Please use {invoice.invoice_number} as the payment reference.
            </Text>
          </View>
        ) : null}

        {invoice.notes ? (
          <View style={styles.section}>
            <Text style={styles.label}>Notes</Text>
            <Text>{invoice.notes}</Text>
          </View>
        ) : null}

        <Text style={styles.footer} fixed>
          {settings?.footer_note ??
            `Thank you for learning with ${settings?.business_name ?? 'Tech Talk Hub'}.`}
        </Text>
      </Page>
    </Document>
  )
}
