import React, { useMemo, useState } from 'react';
import { Dropdown } from '@/components/ui/dropdown';
import {
  AlertTriangle,
  Check,
  Eye,
  KeyRound,
  Lock,
  Mail,
  MessageSquarePlus,
  Pencil,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useAdminStore } from '../../context/AdminStoreContext';
import type { Customer, CustomerMessage } from '../../types/admin';
import { exportToCsv, formatCurrency, formatDateTime, formatShortDate, shortId } from '../../utils/csv';
import {
  EmptyState,
  FilterTabs,
  inputClass,
  labelClass,
  Modal,
  ModuleHeader,
  StatusText,
} from '../ui/SharedUI';

type DetailTab = 'profile' | 'history' | 'notes' | 'security';

export function CustomerManagementView() {
  const {
    state,
    hasPermission,
    addCustomer,
    updateCustomer,
    saving,
    ws,
    addCustomerNote,
    sendCustomerMessage,
    updateCustomerVerification,
    updateCustomerSecurity,
  } = useAdminStore();
  const currency = state.settings.currency;
  const canWrite = hasPermission('write');

  const [search, setSearch] = useState(ws.nav.q ?? '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Customer['status']>('ALL');
  const [tierFilter, setTierFilter] = useState<'ALL' | Customer['tier']>('ALL');
  const [addOpen, setAddOpen] = useState(false);

  // Selected customer by ID so live updates reflect immediately inside modal
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(ws.nav.id ?? null);
  const [detailTab, setDetailTab] = useState<DetailTab>('profile');

  // Edit Customer modal state
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNationality, setEditNationality] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editTier, setEditTier] = useState<Customer['tier']>('Standard');
  const [editStatus, setEditStatus] = useState<Customer['status']>('Active');

  // Add customer form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [nationality, setNationality] = useState('');
  const [address, setAddress] = useState('');
  const [tier, setTier] = useState<Customer['tier']>('Standard');
  const [status, setStatus] = useState<Customer['status']>('Active');

  // Notes, communication & security form states inside detail modal
  const [noteInput, setNoteInput] = useState('');
  const [msgChannel, setMsgChannel] = useState<CustomerMessage['channel']>('Email');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [suspiciousReason, setSuspiciousReason] = useState('');

  const selectedCustomer = useMemo(
    () => state.customers.find((c) => c.id === selectedCustomerId) ?? null,
    [state.customers, selectedCustomerId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.customers.filter((c) => {
      if (statusFilter === 'Pending Verification') { if (c.verification?.email) return false; }
      else if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (tierFilter !== 'ALL' && c.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        shortId(c.id).toLowerCase().includes(q) ||
        c.nationality.toLowerCase().includes(q) ||
        (c.address ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.customers, search, statusFilter, tierFilter]);

  const openDetailModal = (customer: Customer, tab: DetailTab = 'profile') => {
    setSelectedCustomerId(customer.id);
    setDetailTab(tab);
    setNoteInput('');
    setMsgSubject('');
    setMsgBody('');
    setSuspiciousReason('');
  };

  const openEditModal = (customer: Customer) => {
    setEditingCustomerId(customer.id);
    setEditFullName(customer.fullName);
    setEditEmail(customer.email);
    setEditPhone(customer.phone);
    setEditNationality(customer.nationality);
    setEditAddress(customer.address ?? '');
    setEditTier(customer.tier);
    setEditStatus(customer.status);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomerId || !editFullName.trim() || !editEmail.trim()) return;
    if (saving) return;
    if (!(await updateCustomer(editingCustomerId, {
      fullName: editFullName.trim(),
      email: editEmail.trim(),
      phone: editPhone.trim(),
      nationality: editNationality.trim(),
      address: editAddress.trim(),
      tier: editTier,
      status: editStatus,
    }))) return;
    setEditingCustomerId(null);
  };

  const handleExport = () => {
    exportToCsv(
      'an-viet-customers.csv',
      [
        { key: 'id', label: 'Customer ID', accessor: (c) => c.id },
        { key: 'fullName', label: 'Full Name', accessor: (c) => c.fullName },
        { key: 'email', label: 'Email', accessor: (c) => c.email },
        { key: 'phone', label: 'Phone', accessor: (c) => c.phone },
        { key: 'nationality', label: 'Nationality', accessor: (c) => c.nationality },
        { key: 'address', label: 'Address', accessor: (c) => c.address ?? '' },
        { key: 'tier', label: 'Tier', accessor: (c) => c.tier },
        { key: 'status', label: 'Status', accessor: (c) => c.status },
        {
          key: 'verification',
          label: 'Verification',
          accessor: (c) => {
            const v = c.verification;
            const count = [v?.email, v?.phone, v?.identity].filter(Boolean).length;
            return `${count}/3 Verified`;
          },
        },
        { key: 'totalBookings', label: 'Bookings', accessor: (c) => c.totalBookings },
        { key: 'totalSpend', label: 'Total Spend (USD)', accessor: (c) => c.totalSpend },
        { key: 'registeredAt', label: 'Registered At', accessor: (c) => c.registeredAt },
      ],
      filtered,
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) return;
    if (saving) return;
    if (!(await addCustomer({
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      nationality: nationality.trim(),
      address: address.trim(),
      tier,
      status,
    }))) return;
    setFullName('');
    setEmail('');
    setPhone('');
    setAddress('');
    setAddOpen(false);
  };

  const customerBookings = useMemo(() => {
    if (!selectedCustomer) return [];
    return state.bookings.filter((b) => b.customerId === selectedCustomer.id);
  }, [selectedCustomer, state.bookings]);

  const customerPayments = useMemo(() => {
    if (!selectedCustomer) return [];
    const bookingIds = new Set(customerBookings.map((b) => b.id));
    return state.payments.filter(
      (p) => bookingIds.has(p.bookingId),
    );
  }, [selectedCustomer, customerBookings, state.payments]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !noteInput.trim()) return;
    if (saving || !(await addCustomerNote(selectedCustomer.id, noteInput))) return;
    setNoteInput('');
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !msgSubject.trim() || !msgBody.trim()) return;
    if (saving) return;
    if (!(await sendCustomerMessage(selectedCustomer.id, {
      channel: msgChannel,
      subject: msgSubject,
      body: msgBody,
    }))) return;
    setMsgSubject('');
    setMsgBody('');
  };

  const handleFlagSuspicious = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    if (saving || !(await updateCustomerSecurity(selectedCustomer.id, 'flag_suspicious', suspiciousReason))) return;
    setSuspiciousReason('');
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Customer"
        description="Manage customer accounts, personal profiles, verification, bookings, payments, internal notes, messaging, and account security."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by name, email, phone, ID, country, or address..."
        onExportCsv={handleExport}
        primaryActionLabel="Add Customer"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={() => setAddOpen(true)}
        extraFilters={
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'All', count: state.customers.length },
                {
                  value: 'Active',
                  label: 'Active',
                  count: state.customers.filter((c) => c.status === 'Active').length,
                },
                {
                  value: 'Pending Verification',
                  label: 'Unverified',
                  count: state.customers.filter((c) => !c.verification?.email).length,
                },
                {
                  value: 'Suspended',
                  label: 'Suspended',
                  count: state.customers.filter((c) => c.status === 'Suspended').length,
                },
                {
                  value: 'Deactivated',
                  label: 'Deactivated',
                  count: state.customers.filter((c) => c.status === 'Deactivated').length,
                },
              ]}
            />
            <Dropdown
              aria-label="Filter by tier"
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as typeof tierFilter)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">All Tiers</option>
              <option value="Standard">Standard</option>
              <option value="VIP">VIP</option>
              <option value="Corporate">Corporate</option>
                <option value="Partner">Partner</option>
            </Dropdown>
          </div>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No customers match the current filter"
          description="Try clearing your search term or add a new customer account to AN VIET."
          actionLabel="Add Customer"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Customer</th>
                  <th className="py-3 px-4 whitespace-nowrap">Contact</th>
                  <th className="py-3 px-4 whitespace-nowrap">Country</th>
                  <th className="py-3 px-4 whitespace-nowrap">Verification</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tier</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Bookings</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total Spend</th>
                  <th className="py-3 px-4 whitespace-nowrap">Registered</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => {
                  const verifiedCount = [
                    c.verification?.email,
                    c.verification?.phone,
                    c.verification?.identity,
                  ].filter(Boolean).length;
                  const hasSecurityAlert = Boolean(c.security?.suspiciousFlag || c.security?.accessLocked);

                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetailModal(c)}
                          className="text-left group cursor-pointer"
                        >
                          <p className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400">
                            {c.fullName}
                          </p>
                          <p className="text-xs font-mono text-slate-400">
                            {shortId(c.id)}
                            {hasSecurityAlert && (
                              <span className="ml-2 font-sans font-medium text-rose-700 dark:text-rose-400">
                                · {c.security?.suspiciousFlag ? 'Security Alert' : 'Locked'}
                              </span>
                            )}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-slate-700 dark:text-slate-300 text-xs">{c.email}</p>
                        <p className="text-slate-400 text-xs font-mono">{c.phone}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {c.nationality}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap tabular-nums">
                        <span
                          className={
                            verifiedCount === 3
                              ? 'font-medium text-emerald-700 dark:text-emerald-400'
                              : 'font-medium text-amber-700 dark:text-amber-400'
                          }
                        >
                          {verifiedCount}/3 verified
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {c.tier}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        <StatusText status={c.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {c.totalBookings}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatCurrency(c.totalSpend, currency)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {formatShortDate(c.registeredAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(c)}
                            title="View profile, history, notes & security"
                            aria-label={`View profile for ${c.fullName}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              title="Edit customer details"
                              aria-label={`Edit ${c.fullName}`}
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {!c.verification?.email && canWrite && (
                            <button
                              type="button"
                              onClick={() => updateCustomerVerification(c.id, { email: true })}
                              title="Mark email as verified"
                              aria-label={`Verify ${c.fullName}`}
                              className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                            >
                              <UserCheck className="w-4 h-4" />
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() =>
                                updateCustomer(c.id, {
                                  status:
                                    c.status === 'Suspended' || c.status === 'Deactivated'
                                      ? 'Active'
                                      : 'Suspended',
                                })
                              }
                              title={
                                c.status === 'Suspended' || c.status === 'Deactivated'
                                  ? 'Reactivate account'
                                  : 'Suspend account'
                              }
                              aria-label={
                                c.status === 'Suspended' || c.status === 'Deactivated'
                                  ? `Reactivate ${c.fullName}`
                                  : `Suspend ${c.fullName}`
                              }
                              className="p-1.5 rounded-md text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/50 cursor-pointer"
                            >
                              {c.status === 'Suspended' || c.status === 'Deactivated' ? (
                                <ShieldCheck className="w-4 h-4" />
                              ) : (
                                <ShieldAlert className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Customer Account"
        subtitle="Create a customer profile manually"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={labelClass}>Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Tran Hai Yen"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Email Address</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guest@example.com"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Phone Number</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+84 912 000 000"
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street address, city, postal code"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Nationality</label>
              <input
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Tier</label>
              <Dropdown
                value={tier}
                onChange={(e) => setTier(e.target.value as Customer['tier'])}
                className={inputClass}
              >
                <option value="Standard">Standard</option>
                <option value="VIP">VIP</option>
                <option value="Corporate">Corporate</option>
                <option value="Partner">Partner</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Initial Status</label>
              <Dropdown
                value={status}
                onChange={(e) => setStatus(e.target.value as Customer['status'])}
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Suspended">Suspended</option>
                <option value="Deactivated">Deactivated</option>
              </Dropdown>
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Customer Modal */}
      <Modal
        open={Boolean(editingCustomerId)}
        onClose={() => setEditingCustomerId(null)}
        title="Edit Customer Information"
        subtitle={editingCustomerId ? `Updating personal profile and account tier for ${editingCustomerId}` : ''}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className={labelClass}>Full Name</label>
            <input
              required
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Email Address</label>
              <input
                required
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                disabled={!ws.owner}
                className={`${inputClass} disabled:opacity-60`}
              />
              {!ws.owner && <p className="mt-1 text-xs text-slate-500">Only owners can change the email address.</p>}
            </div>
            <div>
              <label className={labelClass}>Phone Number</label>
              <input
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Address</label>
            <input
              value={editAddress}
              onChange={(e) => setEditAddress(e.target.value)}
              placeholder="Street address, city, postal code"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Nationality</label>
              <input
                value={editNationality}
                onChange={(e) => setEditNationality(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Tier</label>
              <Dropdown
                value={editTier}
                onChange={(e) => setEditTier(e.target.value as Customer['tier'])}
                className={inputClass}
              >
                <option value="Standard">Standard</option>
                <option value="VIP">VIP</option>
                <option value="Corporate">Corporate</option>
                <option value="Partner">Partner</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Account Status</label>
              <Dropdown
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as Customer['status'])}
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Suspended">Suspended</option>
                <option value="Deactivated">Deactivated</option>
              </Dropdown>
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingCustomerId(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Profile, Verification, History, Notes, Messaging & Security Modal */}
      <Modal
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomerId(null)}
        title={selectedCustomer ? selectedCustomer.fullName : ''}
        subtitle={
          selectedCustomer
            ? [shortId(selectedCustomer.id), selectedCustomer.email, selectedCustomer.phone].filter(Boolean).join(' · ')
            : ''
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedCustomer && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <FilterTabs<DetailTab>
                value={detailTab}
                onChange={setDetailTab}
                options={[
                  { value: 'profile', label: 'Profile & Verification' },
                  {
                    value: 'history',
                    label: 'Bookings & Payments',
                    count: customerBookings.length + customerPayments.length,
                  },
                  {
                    value: 'notes',
                    label: 'Notes & Messages',
                    count:
                      (selectedCustomer.notes?.length ?? 0) +
                      (selectedCustomer.messages?.length ?? 0),
                  },
                  { value: 'security', label: 'Account Security' },
                ]}
              />

              {canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    // Both modals share a stacking level, so close this one first.
                    setSelectedCustomerId(null);
                    openEditModal(selectedCustomer);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
                </button>
              )}
            </div>

            {/* Tab 1: Profile, Verification & Status */}
            {detailTab === 'profile' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pb-5 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-500">Account Status</span>
                    <p className="mt-1">
                      <StatusText status={selectedCustomer.status} />
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Tier</span>
                    <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {selectedCustomer.tier}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Nationality</span>
                    <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {selectedCustomer.nationality}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Phone</span>
                    <p className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {selectedCustomer.phone}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Registered / Last Active</span>
                    <p className="mt-1 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {formatShortDate(selectedCustomer.registeredAt)} ·{' '}
                      {formatShortDate(selectedCustomer.lastActiveAt)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Lifetime Spend</span>
                    <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrency(selectedCustomer.totalSpend, currency)}
                    </p>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <span className="text-slate-500">Address</span>
                    <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {selectedCustomer.address?.trim() ? selectedCustomer.address : 'Not provided'}
                    </p>
                  </div>
                </div>

                {/* Customer Verification Controls */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                    Customer Verification
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(
                      [
                        { key: 'email', label: 'Email Verification' },
                        { key: 'phone', label: 'Phone Verification' },
                        { key: 'identity', label: 'Identity / ID Check' },
                      ] as const
                    ).map((item) => {
                      const verified = Boolean(selectedCustomer.verification?.[item.key]);
                      return (
                        <div
                          key={item.key}
                          className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                              {item.label}
                            </p>
                            <p
                              className={`text-xs font-medium mt-0.5 ${
                                verified
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {verified ? 'Verified' : 'Unverified'}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() =>
                              updateCustomerVerification(selectedCustomer.id, {
                                [item.key]: !verified,
                              })
                            }
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-40 ${
                              verified
                                ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                            }`}
                          >
                            {verified ? 'Revoke' : 'Verify'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Customer Status Controls */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                    Account Status Controls
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!canWrite || selectedCustomer.status === 'Active'}
                      onClick={() => updateCustomer(selectedCustomer.id, { status: 'Active' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {selectedCustomer.status === 'Suspended' ||
                        selectedCustomer.status === 'Deactivated'
                          ? 'Reactivate Account'
                          : 'Activate Account'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || selectedCustomer.status === 'Suspended'}
                      onClick={() => updateCustomer(selectedCustomer.id, { status: 'Suspended' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-40 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Suspend</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || selectedCustomer.status === 'Deactivated'}
                      onClick={() => updateCustomer(selectedCustomer.id, { status: 'Deactivated' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>Deactivate</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Booking History & Payment History */}
            {detailTab === 'history' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Booking History ({customerBookings.length})
                  </h3>
                  {customerBookings.length === 0 ? (
                    <p className="text-xs text-slate-500">No bookings recorded yet for this account.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {customerBookings.map((b) => (
                        <div key={b.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {b.itemName}
                            </p>
                            <p className="text-slate-500">
                              {shortId(b.id)} · {b.serviceType} · {formatShortDate(b.startDate)} to{' '}
                              {formatShortDate(b.endDate)}
                            </p>
                          </div>
                          <div className="text-right tabular-nums shrink-0">
                            <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                              {formatCurrency(b.totalAmount, currency)}
                            </p>
                            <StatusText status={b.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Payment History ({customerPayments.length})
                  </h3>
                  {customerPayments.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No payment transactions recorded yet for this account.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {customerPayments.map((p) => (
                        <div key={p.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {shortId(p.id)} · {p.method}
                            </p>
                            <p className="text-slate-500 tabular-nums">
                              Booking {p.bookingId} · {formatShortDate(p.transactionDate)}
                            </p>
                          </div>
                          <div className="text-right tabular-nums shrink-0">
                            <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                              {formatCurrency(p.grossAmount, currency)}
                            </p>
                            <StatusText status={p.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Internal Administrative Notes & Customer Communication */}
            {detailTab === 'notes' && (
              <div className="space-y-6">
                {/* Internal Notes */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Internal Administrative Notes
                  </h3>
                  <form onSubmit={handleAddNote} className="flex gap-2 mb-3">
                    <input
                      value={noteInput}
                      disabled={!canWrite}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add internal staff note (not visible to customer)..."
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={!canWrite || !noteInput.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Add Note</span>
                    </button>
                  </form>

                  {(selectedCustomer.notes ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500">No internal notes added yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {(selectedCustomer.notes ?? []).map((note) => (
                        <div key={note.id} className="p-3 text-xs">
                          <div className="flex items-center justify-between text-slate-500 mb-1">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {note.author}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatDateTime(note.createdAt)}
                            </span>
                          </div>
                          <p className="text-slate-800 dark:text-slate-200">{note.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Customer Communication */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Send Customer Notification or Account Message
                  </h3>
                  <form onSubmit={handleSendMessage} className="space-y-3 mb-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className={labelClass}>Channel</label>
                        <Dropdown
                          value={msgChannel}
                          disabled={!canWrite}
                          onChange={(e) =>
                            setMsgChannel(e.target.value as CustomerMessage['channel'])
                          }
                          className={inputClass}
                        >
                          <option value="Email">Email</option>
                          <option value="In-App Notice">In-App Notice</option>
                        </Dropdown>
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>Subject</label>
                        <input
                          required
                          disabled={!canWrite}
                          value={msgSubject}
                          onChange={(e) => setMsgSubject(e.target.value)}
                          placeholder="e.g., Verification reminder or booking update"
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>Message</label>
                      <textarea
                        required
                        rows={2}
                        disabled={!canWrite}
                        value={msgBody}
                        onChange={(e) => setMsgBody(e.target.value)}
                        placeholder="Write account notification or message to customer..."
                        className={inputClass}
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!canWrite || !msgSubject.trim() || !msgBody.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Message</span>
                      </button>
                    </div>
                  </form>

                  <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                    Sent Communication Log ({(selectedCustomer.messages ?? []).length})
                  </h4>
                  {(selectedCustomer.messages ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500">No messages sent to this customer yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {(selectedCustomer.messages ?? []).map((m) => (
                        <div key={m.id} className="p-3 text-xs">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                              <Mail className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                              {m.subject}
                            </span>
                            <span className="text-slate-500 font-mono tabular-nums">
                              {m.channel} · {formatDateTime(m.sentAt)}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{m.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 4: Account Security */}
            {detailTab === 'security' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Account Login Access
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          selectedCustomer.security?.accessLocked
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {selectedCustomer.security?.accessLocked ? 'Access Locked' : 'Access Allowed'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Lock login access immediately if unauthorized sign-ins or payment disputes occur.
                    </p>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => updateCustomerSecurity(selectedCustomer.id, 'toggle_lock')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                        selectedCustomer.security?.accessLocked
                          ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                      }`}
                    >
                      {selectedCustomer.security?.accessLocked ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unlock Account Access</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Lock Account Access</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Password Reset
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {selectedCustomer.security?.lastPasswordResetAt
                        ? `Last reset triggered: ${formatDateTime(
                            selectedCustomer.security.lastPasswordResetAt,
                          )}`
                        : 'No password reset link sent yet.'}
                    </p>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => updateCustomerSecurity(selectedCustomer.id, 'force_reset')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Send Reset Link</span>
                    </button>
                  </div>
                </div>

                {/* Suspicious Activity Management */}
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Suspicious Activity Monitoring
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        selectedCustomer.security?.suspiciousFlag
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {selectedCustomer.security?.suspiciousFlag
                        ? 'Suspicious Activity Flagged'
                        : 'No Suspicious Activity'}
                    </span>
                  </div>

                  {selectedCustomer.security?.suspiciousFlag ? (
                    <div className="space-y-3">
                      <p className="text-xs text-rose-700 dark:text-rose-400">
                        Report details: {selectedCustomer.security.suspiciousNote}
                      </p>
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() =>
                          updateCustomerSecurity(selectedCustomer.id, 'clear_suspicious')
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Mark Reviewed & Clear Alert</span>
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleFlagSuspicious} className="flex flex-col sm:flex-row gap-2">
                      <input
                        value={suspiciousReason}
                        disabled={!canWrite}
                        onChange={(e) => setSuspiciousReason(e.target.value)}
                        placeholder="Describe suspicious activity (e.g., unusual login or payment velocity)..."
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={!canWrite}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Report Suspicious Activity</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
