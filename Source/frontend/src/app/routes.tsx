import { TenantRequestsPage } from '../pages/tenant/TenantRequestsPage'
import { RequestsPage } from '../pages/staff/RequestsPage'
import { TenantInboxPage } from '../pages/tenant/TenantInboxPage'
import { ReportsPage } from '../pages/staff/ReportsPage'
import { AuditPage } from '../pages/staff/AuditPage'
import { SettingsPage } from '../pages/staff/SettingsPage'
import { AnnouncementsPage } from '../pages/staff/AnnouncementsPage'
import { RequestRenewalPage } from '../pages/staff/RequestRenewalPage'
import { GuestViewingPage } from '../pages/guest/GuestViewingPage'
import type { RouteObject } from 'react-router'
import { PublicLayout } from '../layouts/PublicLayout'
import { TenantLayout } from '../layouts/TenantLayout'
import { GuestLayout } from '../layouts/GuestLayout'
import { StaffLayout } from '../layouts/StaffLayout'
import { PlaceholderPage } from '../pages/public/PlaceholderPage'
import { PublicRoomsPage } from '../pages/public/PublicRoomsPage'
import { PublicAreasPage } from '../pages/public/PublicAreasPage'
import { PublicServicesPage } from '../pages/public/PublicServicesPage'
import { PublicContactPage } from '../pages/public/PublicContactPage'
import { PublicBuildingPage } from '../pages/public/PublicBuildingPage'
import { PublicRoomPage } from '../pages/public/PublicRoomPage'
import { NotFoundPage } from '../pages/public/NotFoundPage'
import { LoginPage } from '../pages/public/LoginPage'
import { ChangePasswordPage } from '../pages/public/ChangePasswordPage'
import { ForgotPasswordPage } from '../pages/public/ForgotPasswordPage'
import { RegisterPage } from '../pages/public/RegisterPage'
import { VerifyEmailPage } from '../pages/public/VerifyEmailPage'
import { GoogleProfilePage } from '../pages/public/GoogleProfilePage'
import { LoginCodePage } from '../pages/public/LoginCodePage'
import { GuestHomePage } from '../pages/guest/GuestHomePage'
import { GuestAccountPage } from '../pages/guest/GuestAccountPage'
import { TenantHomePage } from '../pages/tenant/TenantHomePage'
import { TenantAccountPage } from '../pages/tenant/TenantAccountPage'
import { StaffHomePage } from '../pages/staff/StaffHomePage'
import { StaffChatInboxPage } from '../pages/staff/StaffChatInboxPage'
import { TeamGroupPage } from '../pages/staff/TeamGroupPage'
import { TasksPage } from '../pages/staff/TasksPage'
import { StaffAccountPage } from '../pages/staff/StaffAccountPage'
import { BuildingsPage } from '../pages/staff/BuildingsPage'
import { BuildingDetailPage } from '../pages/staff/BuildingDetailPage'
import { ManagersPage } from '../pages/staff/ManagersPage'
import { AccountsPage } from '../pages/staff/AccountsPage'
import { RoomsPage } from '../pages/staff/RoomsPage'
import { PricesPage } from '../pages/staff/PricesPage'
import { ApprovalsPage } from '../pages/staff/ApprovalsPage'
import { ViewingsPage } from '../pages/staff/ViewingsPage'
import { ContractsPage } from '../pages/staff/ContractsPage'
import { ContractCreatePage } from '../pages/staff/ContractCreatePage'
import { ContractDetailPage } from '../pages/staff/ContractDetailPage'
import { ContractPrintPage } from '../pages/staff/ContractPrintPage'
import { VehiclesPage } from '../pages/staff/VehiclesPage'
import { MetersPage } from '../pages/staff/MetersPage'
import { InvoicesPage } from '../pages/staff/InvoicesPage'
import { InvoiceDetailPage } from '../pages/staff/InvoiceDetailPage'
import { BankTransactionsPage } from '../pages/staff/BankTransactionsPage'
import { TenantContractsPage } from '../pages/tenant/TenantContractsPage'
import { TenantContractDetailPage } from '../pages/tenant/TenantContractDetailPage'
import { TenantContractPrintPage } from '../pages/tenant/TenantContractPrintPage'
import { TenantInvoicesPage } from '../pages/tenant/TenantInvoicesPage'
import { TenantInvoiceDetailPage } from '../pages/tenant/TenantInvoiceDetailPage'
import { GuestOnly, RequireAuth } from './RequireAuth'
import { ChatPageMount } from './chat-host'

export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <></> }, // UI-11: the entry screen (PublicLayout) covers /
      { path: '/timphong', element: <PlaceholderPage /> },
      { path: '/phong', element: <PublicRoomsPage /> },
      { path: '/khu-vuc', element: <PublicAreasPage /> },
      { path: '/dich-vu', element: <PublicServicesPage /> },
      { path: '/lien-he', element: <PublicContactPage /> },
      { path: '/tro-chuyen', element: <ChatPageMount /> },
      { path: '/toa/:id', element: <PublicBuildingPage /> },
      { path: '/phong/:id', element: <PublicRoomPage /> },
      { element: <GuestOnly />, children: [
        { path: '/dang-nhap', element: <LoginPage /> },
        { path: '/dang-ky', element: <RegisterPage /> },
        { path: '/xac-minh-email', element: <VerifyEmailPage /> },
        { path: '/hoan-tat-google', element: <GoogleProfilePage /> },
        { path: '/dang-nhap-ma', element: <LoginCodePage /> },
      ] },
      { path: '/quen-mat-khau', element: <ForgotPasswordPage /> },
      { element: <RequireAuth allow="any" />, children: [{ path: '/doi-mat-khau', element: <ChangePasswordPage /> }] },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: '/thue',
    element: <RequireAuth allow={['TENANT']} />,
    children: [{
      element: <TenantLayout />,
      children: [
        { index: true, element: <TenantHomePage /> },
        { path: 'tai-khoan', element: <TenantAccountPage /> },
        { path: 'hop-dong', element: <TenantContractsPage /> },
        { path: 'hop-dong/:id', element: <TenantContractDetailPage /> },
        { path: 'hop-dong/:id/in', element: <TenantContractPrintPage /> },
        { path: 'thong-bao', element: <TenantInboxPage /> },
        { path: 'yeu-cau', element: <TenantRequestsPage /> },
        { path: 'yeu-cau/:id', element: <TenantRequestsPage /> },
        { path: 'hoa-don', element: <TenantInvoicesPage /> },
        { path: 'hoa-don/:id', element: <TenantInvoiceDetailPage /> },
      ],
    }],
  },
  {
    path: '/ql',
    element: <RequireAuth allow={['MANAGER', 'BOSS']} />,
    children: [{
      element: <StaffLayout />,
      children: [
        { index: true, element: <StaffHomePage /> },
        { path: 'tai-khoan', element: <StaffAccountPage /> },
        { path: 'tin-nhan', element: <StaffChatInboxPage /> },
        { path: 'toa-nha', element: <BuildingsPage /> },
        { path: 'toa-nha/:id', element: <BuildingDetailPage /> },
        { path: 'phong', element: <RoomsPage /> },
        { path: 'don-gia', element: <PricesPage /> },
        { path: 'lich-hen', element: <ViewingsPage /> },
        { path: 'hop-dong', element: <ContractsPage /> },
        { path: 'hop-dong/moi', element: <ContractCreatePage /> },
        { path: 'hop-dong/:id', element: <ContractDetailPage /> },
        { path: 'hop-dong/:id/gia-han', element: <RequestRenewalPage /> },
        { path: 'hop-dong/:id/in', element: <ContractPrintPage /> },
        { path: 'xe', element: <VehiclesPage /> },
        { path: 'chi-so', element: <MetersPage /> },
        { path: 'hoa-don', element: <InvoicesPage /> },
        { path: 'hoa-don/:id', element: <InvoiceDetailPage /> },
        { path: 'yeu-cau', element: <RequestsPage /> },
        { path: 'thong-bao', element: <AnnouncementsPage /> },
        { path: 'bao-cao', element: <ReportsPage /> },
        { path: 'nhom', element: <TeamGroupPage /> },
        { path: 'viec', element: <TasksPage /> },
        // Boss-only pages: the guard blocks a manager who types the URL, not only the menu (AUTH-06, UI-08).
        { element: <RequireAuth allow={['BOSS']} />, children: [
          { path: 'nhat-ky', element: <AuditPage /> },
          { path: 'cai-dat', element: <SettingsPage /> },
          { path: 'nhan-su', element: <ManagersPage /> },
          { path: 'tai-khoan-nguoi-dung', element: <AccountsPage /> }, // D-52, ACC-01
          { path: 'duyet-gia', element: <ApprovalsPage /> },
          { path: 'giao-dich', element: <BankTransactionsPage /> },
        ] },
      ],
    }],
  },
  {
    path: '/toi',
    element: <RequireAuth allow={['GUEST', 'TENANT']} />,
    children: [{
      element: <GuestLayout />,
      children: [
        { index: true, element: <GuestHomePage /> },
        { path: 'tai-khoan', element: <GuestAccountPage /> },
        { path: 'lich-hen/:id', element: <GuestViewingPage /> },
      ],
    }],
  },
]
