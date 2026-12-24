import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider } from '@/lib/AuthContext';
import { ThemeProvider } from '@/lib/theme';
import ScrollToTop from './components/ScrollToTop';
import AppLayout from '@/components/AppLayout';
import { VehicleProvider } from '@/lib/vehicleContext';
import Garage from '@/pages/Garage';
import Manutencoes from '@/pages/Manutencoes';
import Combustivel from '@/pages/Combustivel';
import Gastos from '@/pages/Gastos';
import Historico from '@/pages/Historico';

function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <ScrollToTop />
            <Routes>
              <Route
                element={
                  <VehicleProvider>
                    <AppLayout />
                  </VehicleProvider>
                }
              >
                <Route path="/" element={<Garage />} />
                <Route path="/manutencoes" element={<Manutencoes />} />
                <Route path="/combustivel" element={<Combustivel />} />
                <Route path="/gastos" element={<Gastos />} />
                <Route path="/historico" element={<Historico />} />
              </Route>
              <Route path="*" element={<PageNotFound />} />
            </Routes>
          </Router>
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>
    </AuthProvider>
  )
}

export default App
