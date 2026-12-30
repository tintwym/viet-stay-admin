export type NavSectionId =
  | 'dashboard'
  | 'customers'
  | 'homestays'
  | 'rooms'
  | 'trip-packages'
  | 'trip-schedules'
  | 'tour-guides'
  | 'transportation'
  | 'bookings'
  | 'payments'
  | 'reviews'
  | 'promotions'
  | 'support'
  | 'reports'
  | 'settings'
  | 'plans'
  | 'documents';

export type AdminRole = 'Super Admin' | 'Operations Manager' | 'Finance Officer' | 'Support Lead' | 'Viewer';

export interface CustomerVerification {
  email: boolean;
  phone: boolean;
  identity: boolean;
}

export interface CustomerNote {
  id: string;
  author: string;
  content: string;
  createdAt: string;
}

export interface CustomerMessage {
  id: string;
  subject: string;
  body: string;
  channel: 'Email' | 'In-App Notice';
  sentAt: string;
  sentBy: string;
}

export interface CustomerSecurity {
  accessLocked: boolean;
  suspiciousFlag: boolean;
  suspiciousNote?: string;
  lastPasswordResetAt?: string;
}

export interface Customer {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  nationality: string;
  address?: string;
  tier: 'Standard' | 'VIP' | 'Corporate' | 'Partner';
  status: 'Active' | 'Pending Verification' | 'Suspended' | 'Deactivated';
  registeredAt: string;
  totalBookings: number;
  totalSpend: number;
  lastActiveAt: string;
  verification?: CustomerVerification;
  notes?: CustomerNote[];
  messages?: CustomerMessage[];
  security?: CustomerSecurity;
}

export interface HomestayVerification {
  ownershipDoc: boolean;
  identityVerified: boolean;
  safetyCompliance: boolean;
  notes?: string;
}

export interface HomestayHouseRules {
  checkInTime: string;
  checkOutTime: string;
  smokingAllowed: boolean;
  petsAllowed: boolean;
  additionalRules?: string;
}

export interface Homestay {
  id: string;
  name: string;
  description?: string;
  address?: string;
  location: string;
  province?: string;
  city?: string;
  district?: string;
  mapLocation?: string;
  region: 'Northern Highlands' | 'Central Heritage' | 'Southern Coast' | 'Mekong Delta';
  ownerType?: 'Homeowner' | 'Provider';
  hostName: string;
  hostEmail: string;
  hostPhone?: string;
  totalRooms: number;
  basePricePerNight: number;
  rating: number;
  approvalStatus: 'Approved' | 'Pending Approval' | 'Changes Requested' | 'Rejected' | 'Suspended';
  propertyStatus?: 'Active' | 'Inactive' | 'Pending' | 'Suspended';
  approvalNote?: string;
  featured?: boolean;
  facilities?: string[];
  images?: string[];
  imageUrl?: string;
  verification?: HomestayVerification;
  houseRules?: HomestayHouseRules;
  createdAt: string;
}

export interface RoomDateBlock {
  id: string;
  startDate: string;
  endDate: string;
  reason?: string;
}

export interface RoomSpecialPricing {
  weekendPrice?: number;
  holidayPrice?: number;
  peakSeasonPrice?: number;
}

export interface Room {
  id: string;
  homestayId: string;
  homestayName: string;
  roomCode: string;
  roomType: string;
  roomCategory?: string;
  capacity: number;
  maxAdults?: number;
  maxChildren?: number;
  bedType?: string;
  bathroomType?: 'Private Ensuite' | 'Shared Bathroom' | 'Open-Air Rain Shower';
  pricePerNight: number;
  seasonalPrice?: number;
  specialPricing?: RoomSpecialPricing;
  totalUnits?: number;
  availableUnits?: number;
  unavailableDates?: RoomDateBlock[];
  amenities: string[];
  images?: string[];
  imageUrl?: string;
  status: 'Available' | 'Occupied' | 'Maintenance' | 'Unavailable';
  roomStatus?: 'Active' | 'Inactive';
}

export interface TripItineraryDay {
  day: number;
  title: string;
  activities: string;
  meals?: string;
  accommodation?: string;
}

export interface TripPackagePricing {
  adultPrice: number;
  childPrice: number;
  groupPrice: number;
  minGroupForDiscount?: number;
}

export interface TripPackage {
  id: string;
  title: string;
  description?: string;
  highlights?: string[];
  destination: string;
  locations?: string[];
  durationDays: number;
  durationNights: number;
  pricePerGuest: number;
  pricing?: TripPackagePricing;
  minParticipants?: number;
  maxGroupSize: number;
  category: string;
  inclusions?: string[];
  exclusions?: string[];
  itinerary?: TripItineraryDay[];
  meetingPoint?: string;
  departureLocation?: string;
  cancellationPolicy?: string;
  approvalStatus: 'Active' | 'Pending Approval' | 'Rejected' | 'Draft' | 'Archived';
  packageStatus?: 'Draft' | 'Published' | 'Inactive' | 'Suspended';
  approvalNote?: string;
  featured?: boolean;
  rating: number;
  images?: string[];
  videos?: string[];
  imageUrl?: string;
  createdAt: string;
}

export interface ScheduleNotificationEntry {
  id: string;
  subject: string;
  message: string;
  recipientsCount: number;
  sentAt: string;
  sentBy: string;
}

export interface TripSchedule {
  id: string;
  packageId: string;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  departureTime?: string;
  returnTime?: string;
  guideId: string;
  guideName: string;
  transportId: string;
  transportName: string;
  totalSeats: number;
  bookedSeats: number;
  notes?: string;
  notificationsLog?: ScheduleNotificationEntry[];
  bookingIds?: string[];
  status:
    | 'Scheduled'
    | 'Full'
    | 'Ongoing'
    | 'Completed'
    | 'Cancelled'
    | 'Upcoming'
    | 'In Progress';
}

export interface GuideVerification {
  status: 'Verified' | 'Pending' | 'Rejected';
  identityVerified: boolean;
  credentialVerified: boolean;
  backgroundChecked: boolean;
  idDocumentNumber?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  note?: string;
}

export interface GuideCredentialDoc {
  id: string;
  title: string;
  docNumber: string;
  issuer: string;
  expiryDate: string;
  fileUrl?: string;
  verified: boolean;
}

export interface GuideAvailabilitySlot {
  id: string;
  startDate: string;
  endDate: string;
  note?: string;
}

export interface GuidePayoutRecord {
  id: string;
  scheduleId?: string;
  tripTitle: string;
  amount: number;
  payoutDate: string;
  method: PaymentTransaction['method'];
  status: 'Paid' | 'Pending';
  notes?: string;
}

export interface TourGuide {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  address?: string;
  profilePhoto?: string;
  languages: string[];
  specializations?: string[];
  regionSpecialty: string;
  yearsExperience?: number;
  licenseNumber: string;
  licenseType?: 'International Guide Card' | 'Domestic Guide Card' | 'Specialist Permit';
  licenseExpiry?: string;
  credentials?: GuideCredentialDoc[];
  verification?: GuideVerification;
  availableDates?: GuideAvailabilitySlot[];
  feePerTrip?: number;
  payouts?: GuidePayoutRecord[];
  rating: number;
  completedTripsCount?: number;
  assignedTripsCount: number;
  status: 'Active' | 'Inactive' | 'Suspended' | 'Available' | 'On Tour' | 'Pending Approval';
  joinedAt: string;
}

export interface VehicleAvailabilitySlot {
  id: string;
  startDate: string;
  endDate: string;
  note?: string;
}

export interface VehicleTransferRecord {
  id: string;
  transferType: 'Airport' | 'Hotel' | 'Station';
  guestName: string;
  pickupLocation: string;
  dropoffLocation: string;
  transferDate: string;
  transferTime: string;
  passengers: number;
  price: number;
  status: 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';
}

export interface VehiclePricing {
  airportTransferPrice: number;
  hotelTransferPrice: number;
  stationTransferPrice: number;
  dailyRentalPrice: number;
  perKmRate?: number;
}

export interface VehicleMaintenanceRecord {
  id: string;
  serviceDate: string;
  serviceType: string;
  workshop: string;
  cost: number;
  nextServiceDate?: string;
  notes?: string;
  status: 'Completed' | 'Scheduled' | 'In Progress';
}

export interface VehicleDocumentRecord {
  id: string;
  title: string;
  docNumber: string;
  provider?: string;
  expiryDate: string;
  fileUrl?: string;
  verified: boolean;
}

export interface Transportation {
  id: string;
  vehicleName: string;
  model?: string;
  year?: number;
  plateNumber: string;
  type: string;
  capacity: number;
  images?: string[];
  imageUrl?: string;
  driverName: string;
  driverPhone: string;
  driverLicenseNumber?: string;
  baseRegion: string;
  availableDates?: VehicleAvailabilitySlot[];
  transfers?: VehicleTransferRecord[];
  pricing?: VehiclePricing;
  maintenanceRecords?: VehicleMaintenanceRecord[];
  insuranceProvider?: string;
  insurancePolicyNumber?: string;
  insuranceExpiry?: string;
  documents?: VehicleDocumentRecord[];
  status:
    | 'Available'
    | 'Assigned'
    | 'Under Maintenance'
    | 'Inactive'
    | 'Ready'
    | 'In Transit'
    | 'Maintenance';
}

export interface BookingParticipant {
  id: string;
  fullName: string;
  ageGroup: 'Adult' | 'Child';
  idNumber?: string;
  specialRequest?: string;
}

export interface BookingGuestInfo {
  leadGuestName: string;
  leadGuestEmail: string;
  leadGuestPhone: string;
  nationality?: string;
  participants: BookingParticipant[];
}

export interface BookingAssignment {
  homestayId?: string;
  homestayName?: string;
  roomId?: string;
  roomCode?: string;
  roomName?: string;
  tripPackageId?: string;
  tripPackageTitle?: string;
  scheduleId?: string;
  guideId?: string;
  guideName?: string;
  transportId?: string;
  transportName?: string;
}

export interface BookingCancellationInfo {
  requestedBy: 'Customer' | 'Admin';
  reason: string;
  cancelledAt: string;
  cancelledBy: string;
  cancellationFee: number;
  status: 'Pending Request' | 'Cancelled' | 'Rejected';
}

export interface BookingRefundRequest {
  id: string;
  amount: number;
  reason: string;
  method: PaymentTransaction['method'];
  requestedBy: string;
  requestedAt: string;
  status: 'Pending' | 'Approved' | 'Processed' | 'Rejected';
  processedAt?: string;
  processedBy?: string;
  adminNote?: string;
}

export interface BookingNotificationEntry {
  id: string;
  type: 'Confirmation' | 'Reminder' | 'Cancellation' | 'Modification';
  channel: 'Email' | 'SMS' | 'In-App Notice';
  recipient: string;
  subject: string;
  message: string;
  sentAt: string;
  sentBy: string;
}

export interface BookingHistoryEntry {
  id: string;
  action: string;
  details: string;
  actor: string;
  timestamp: string;
}

export interface Booking {
  id: string;
  invoiceNumber?: string;
  customerId: string;
  customerName: string;
  serviceType: 'Homestay' | 'Trip Package' | 'Combined';
  itemId: string;
  itemName: string;
  startDate: string;
  endDate: string;
  guests: number;
  totalAmount: number;
  paymentStatus: 'Paid' | 'Partial' | 'Pending' | 'Refunded';
  paidAmount?: number;
  refundable?: number;
  status: 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';
  createdAt: string;
  notes?: string;
  guestInfo?: BookingGuestInfo;
  assignments?: BookingAssignment;
  cancellation?: BookingCancellationInfo;
  refundRequests?: BookingRefundRequest[];
  notificationsLog?: BookingNotificationEntry[];
  history?: BookingHistoryEntry[];
  couponCode?: string;
  discountAmount?: number;
}

export interface PaymentTransaction {
  id: string;
  bookingId: string;
  customerName: string;
  method: 'Stripe' | 'Credit Card' | 'Debit Card' | 'Bank Transfer' | 'MMQR' | 'E-wallet' | 'Cash' | 'Other';
  gatewayName?: string;
  paymentType?: 'Full' | 'Deposit' | 'Balance';
  grossAmount: number;
  paidAmount?: number;
  remainingBalance?: number;
  platformFee: number;
  netAmount: number;
  status: 'Paid' | 'Partial' | 'Pending' | 'Refunded' | 'Failed';
  transactionDate: string;
  bankReference?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  gatewayReportedAmount?: number;
  reconciliationStatus?: 'Matched' | 'Discrepancy' | 'Pending';
  reconciledAt?: string;
  settlementBatchRef?: string;
}

export interface PaymentGatewayConfig {
  id: string;
  name: string;
  provider: string;
  supportedMethods: PaymentTransaction['method'][];
  enabled: boolean;
  mode: 'Live' | 'Sandbox';
  merchantId: string;
  gatewayFeePct: number;
  settlementDays: number;
}

export interface PartnerPayout {
  id: string;
  category: 'Host' | 'Tour Operator' | 'Driver';
  recipientId: string;
  recipientName: string;
  referenceItem: string;
  grossAmount: number;
  commissionPct: number;
  payoutAmount: number;
  method: PaymentTransaction['method'];
  payoutDate: string;
  status: 'Scheduled' | 'Processing' | 'Paid';
  notes?: string;
}

export interface OperationalExpense {
  id: string;
  title: string;
  category:
    | 'Marketing'
    | 'Office & Admin'
    | 'Vehicle Fuel & Tolls'
    | 'Property Maintenance'
    | 'Software & Hosting'
    | 'Guide Fees'
    | 'Other';
  vendor: string;
  amount: number;
  expenseDate: string;
  paymentMethod: PaymentTransaction['method'];
  reference?: string;
  status: 'Recorded' | 'Approved' | 'Paid';
  notes?: string;
}

export interface FinancialAdjustment {
  id: string;
  transactionId?: string;
  bookingId?: string;
  type: 'Credit' | 'Debit' | 'Fee Waiver' | 'Tax Correction' | 'Write-off';
  amount: number;
  reason: string;
  approvedBy: string;
  status?: string;
  createdAt: string;
}

export interface Review {
  id: string;
  customerId?: string;
  customerName: string;
  targetType: 'Homestay' | 'Trip Package' | 'Tour Guide' | 'Transportation';
  targetId?: string;
  targetName: string;
  bookingId?: string;
  verifiedBooking?: boolean;
  sample?: boolean;
  rating: number;
  comment: string;
  providerName?: string;
  providerReply?: string;
  providerRepliedAt?: string;
  adminReply?: string;
  reportedBy?: 'Customer' | 'Provider';
  reportReason?: string;
  reportedAt?: string;
  status: 'Pending' | 'Published' | 'Hidden' | 'Reported' | 'Flagged';
  createdAt: string;
}

export type PromotionServiceScope =
  | 'All Services'
  | 'Homestays'
  | 'Rooms'
  | 'Trip Packages'
  | 'Selected Services';

export type PromotionStatus = 'Draft' | 'Active' | 'Expired' | 'Suspended';

export interface Promotion {
  id: string;
  code: string;
  title: string;
  description?: string;
  discountType: 'Percentage' | 'Fixed Amount';
  discountValue: number;
  minBookingAmount: number;
  maxDiscountAmount?: number;
  usedCount: number;
  maxUses: number;
  serviceScope: PromotionServiceScope;
  selectedServiceIds?: string[];
  customerEligibility: 'All Customers' | 'Selected Groups';
  eligibleTiers?: Array<Customer['tier']>;
  firstBookingOnly?: boolean;
  isSeasonal?: boolean;
  seasonLabel?: string;
  startDate: string;
  expiryDate: string;
  featured?: boolean;
  status: PromotionStatus | 'Scheduled' | 'Disabled';
}

export interface CouponValidationInput {
  code: string;
  customerId?: string;
  isNewCustomerOverride?: boolean;
  customerTierOverride?: Customer['tier'];
  serviceCategory?: 'Homestay' | 'Room' | 'Trip Package' | 'Combined';
  serviceId?: string;
  homestayId?: string;
  roomId?: string;
  tripPackageId?: string;
  bookingAmount: number;
  checkoutDate?: string;
}

export interface CouponValidationResult {
  valid: boolean;
  reason?: string;
  discountAmount: number;
  finalAmount: number;
  promotion?: Promotion;
}

export type SupportTicketCategory =
  | 'Customer Inquiry'
  | 'Booking Issues'
  | 'Payment Issues'
  | 'Homestay Complaints'
  | 'Trip Complaints'
  | 'Cancellation Assistance';

export type SupportTicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type SupportTicketStatus = 'Open' | 'In Progress' | 'Pending' | 'Resolved';

export interface SupportMessage {
  id: string;
  sender: 'Customer' | 'Support Staff' | 'Manager';
  senderName: string;
  body: string;
  sentAt: string;
  templateUsed?: string;
}

export interface SupportInternalNote {
  id: string;
  author: string;
  role: string;
  note: string;
  createdAt: string;
}

export interface SupportAttachment {
  id: string;
  name: string;
  fileType: 'Image' | 'Document';
  sizeLabel: string;
  url: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface SupportTicket {
  id: string;
  customerId?: string;
  customerName: string;
  customerEmail: string;
  bookingId?: string;
  subject: string;
  category:
    | SupportTicketCategory
    | 'Booking Change'
    | 'Refund Request'
    | 'Homestay Issue'
    | 'Guide Feedback';
  priority: SupportTicketPriority | 'Normal';
  assignedAgent: string;
  status: SupportTicketStatus | 'Closed';
  createdAt: string;
  lastMessage: string;
  messages?: SupportMessage[];
  internalNotes?: SupportInternalNote[];
  attachments?: SupportAttachment[];
  escalated?: boolean;
  escalatedTo?: string;
  escalationReason?: string;
  escalatedAt?: string;
}

export interface SupportResponseTemplate {
  id: string;
  title: string;
  category: SupportTicketCategory | 'General';
  subject: string;
  body: string;
  updatedAt: string;
}

export interface SupportFaqItem {
  id: string;
  question: string;
  answer: string;
  category: SupportTicketCategory | 'General';
  status: 'Published' | 'Draft';
  updatedAt: string;
  updatedBy: string;
}

export interface ActivityEvent {
  id: string;
  type: 'booking' | 'registration' | 'payment' | 'cancellation' | 'approval';
  title: string;
  detail: string;
  timestamp: string;
  targetSection: NavSectionId;
}

export interface AdminNotification {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  timestamp: string;
  read: boolean;
  targetSection: NavSectionId;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: AdminRole;
  action: string;
  module: string;
  timestamp: string;
}

export interface AdminUserAccount {
  id: string;
  fullName: string;
  email: string;
  role: AdminRole;
  department: string;
  status: 'Active' | 'Suspended';
  twoFactorEnabled: boolean;
  password?: string;
  lastLoginAt: string;
}

export type AdminPermissionKey = 'write' | 'approve' | 'finance' | 'settings';

export type RolePermissionMatrix = Record<AdminRole, Record<AdminPermissionKey, boolean>>;

export interface WebsiteBanner {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetUrl: string;
  imageUrl: string;
  placement: 'Homepage Hero' | 'Announcement Bar';
  active: boolean;
}

export interface WebsitePageContent {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  imageUrl?: string;
  published: boolean;
  updatedAt: string;
}

export interface DestinationItem {
  id: string;
  name: string;
  province: string;
  region: 'Northern Highlands' | 'Central Heritage' | 'Southern Coast' | 'Mekong Delta';
  highlights: string;
  featured: boolean;
  status: 'Active' | 'Hidden';
}

export interface CatalogCategoryItem {
  id: string;
  scope: 'Homestay' | 'Room' | 'Trip Package';
  name: string;
  description: string;
  active: boolean;
}

export interface CurrencyConfigItem {
  code: string;
  name: string;
  symbol: string;
  rateToUsd: number;
  enabled: boolean;
}

export interface LanguageConfigItem {
  code: string;
  name: string;
  nativeName: string;
  enabled: boolean;
  isDefault?: boolean;
}

export interface SystemEmailTemplate {
  id: string;
  eventKey: string;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
  updatedAt: string;
}

export interface SystemIntegrationConfig {
  id: string;
  category: 'Maps' | 'Payment Gateway' | 'Messaging & Email' | 'Storage & Analytics';
  name: string;
  provider: string;
  endpointOrKeyMask: string;
  enabled: boolean;
  lastSyncedAt: string;
}

export interface SystemBackupRecord {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
  sizeLabel: string;
  recordCount: number;
  type: 'Manual' | 'Scheduled';
}

export interface SystemSettings {
  companyName: string;
  logoUrl?: string;
  siteDescription?: string;
  hqAddress?: string;
  supportEmail: string;
  hotline: string;
  currency: 'USD' | 'VND' | 'MMK';
  supportedCurrencies?: CurrencyConfigItem[];
  defaultLanguage?: string;
  supportedLanguages?: LanguageConfigItem[];
  platformCommissionPct: number;
  homestayCommissionPct?: number;
  tripCommissionPct?: number;
  transportCommissionPct?: number;
  taxRatePct: number;
  serviceChargePct?: number;
  taxInclusivePricing?: boolean;
  taxIdNumber?: string;
  invoiceFooter?: string;
  paymentMethods?: string[];
  bookingConfirmationMode?: 'Instant' | 'Manual Admin Approval';
  freeCancellationHours?: number;
  unpaidExpiryHours?: number;
  maxGuestsPerBooking?: number;
  allowPartialPayments?: boolean;
  defaultDepositPct?: number;
  autoVerifyGatewayPayments?: boolean;
  payoutHoldDays?: number;
  bankSettlementAccount?: string;
  notifyEmailEnabled?: boolean;
  notifySmsEnabled?: boolean;
  notifyWebsiteEnabled?: boolean;
  notifyOnNewBooking?: boolean;
  notifyOnCancellation?: boolean;
  notifyOnPayout?: boolean;
  termsContent?: string;
  termsUpdatedAt?: string;
  privacyContent?: string;
  privacyRetentionDays?: number;
  privacyUpdatedAt?: string;
  cancellationPolicyContent?: string;
  cancellationUpdatedAt?: string;
  passwordMinLength?: number;
  requireSpecialChars?: boolean;
  passwordExpiryDays?: number;
  maxLoginAttempts?: number;
  lockoutMinutes?: number;
  enforceAdmin2fa?: boolean;
  sessionTimeoutMinutes?: number;
  sessionPin: string;
  requirePinOnSensitiveActions: boolean;
  auditLoggingEnabled: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  maintenanceEta?: string;
  darkMode: boolean;
  depositAmount?: number;
  cancelCutoffDays?: number;
  minLeadDays?: number;
  maxNights?: number;
  requireApproval?: boolean;
  requireVerifiedReviews?: boolean;
  cardPaymentsEnabled?: boolean;
  notifyTelegram?: boolean;
  autoReminders?: boolean;
  autoPaymentReminders?: boolean;
  reminderDays?: number;
  taxName?: string;
  adminLoginAttempts?: number;
  guestSessionDays?: number;
  adminSessionHours?: number;
  mapProvider?: string;
}

export interface ReportColumnDef<T> {
  key: string;
  label: string;
  defaultVisible: boolean;
  accessor: (row: T) => string | number;
}
