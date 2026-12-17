# @nazarudin94/framerbac-frontend

Komponen React, route guards (`RequireAuth`, `RequirePermission`), dynamic multi-module `AppShell`, dan UI administrasi RBAC (`UsersPage`, `RolesPage`, `MenusPage`, `ModulesPage`, `ResourceManager`) untuk aplikasi berbasis `frameRbac`.

## Instalasi

```bash
npm install @nazarudin94/framerbac-frontend react react-dom react-router-dom lucide-react
```

## Penggunaan di Aplikasi Host

1. Import stylesheet dasar di `src/main.tsx`:
   ```tsx
   import "@nazarudin94/framerbac-frontend/styles.css";
   ```

2. Bungkus aplikasi dengan `AuthProvider` dan daftarkan route bisnis Anda:
   ```tsx
   import { BrowserRouter, Route, Routes } from "react-router-dom";
   import { GraduationCap } from "lucide-react";
   import {
     AppShell,
     AuthProvider,
     DashboardPage,
     LoginPage,
     MenusPage,
     ModulesPage,
     RequireAuth,
     RequirePermission,
     RolesPage,
     UserAccessPage,
     UsersPage,
   } from "@nazarudin94/framerbac-frontend";

   export default function App() {
     return (
       <BrowserRouter>
         <AuthProvider apiBaseUrl={import.meta.env.VITE_API_URL}>
           <Routes>
             <Route path="/login" element={<LoginPage brandTitle="SIAKAD" />} />
             <Route element={<RequireAuth />}>
               <Route
                 element={
                   <AppShell
                     brandTitle="SIAKAD"
                     brandSubtitle="Sistem Akademik"
                     icons={{ "graduation-cap": GraduationCap }}
                   />
                 }
               >
                 <Route path="dashboard" element={<DashboardPage />} />
                 <Route element={<RequirePermission code="core:user:read" />}>
                   <Route path="core/users" element={<UsersPage />} />
                   <Route path="core/user-access" element={<UserAccessPage />} />
                 </Route>
                 <Route element={<RequirePermission code="core:role:read" />}>
                   <Route path="core/roles" element={<RolesPage />} />
                 </Route>
                 <Route element={<RequirePermission code="core:menu:read" />}>
                   <Route path="core/menus" element={<MenusPage />} />
                 </Route>
                 <Route element={<RequirePermission code="core:module:read" />}>
                   <Route path="core/modules" element={<ModulesPage />} />
                 </Route>
               </Route>
             </Route>
           </Routes>
         </AuthProvider>
       </BrowserRouter>
     );
   }
   ```
