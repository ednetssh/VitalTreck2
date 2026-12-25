import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  History, 
  TrendingUp, 
  Activity, 
  Heart, 
  Brain, 
  Trash2, 
  ChevronRight,
  AlertCircle,
  Calendar,
  Clock,
  LogOut,
  User,
  Mail,
  Lock,
  ArrowRight,
  Sun,
  Moon,
  Bell,
  Pill,
  CheckCircle2,
  Timer,
  Sparkles,
  Lightbulb,
  Apple,
  Dumbbell,
  Moon as MoonIcon,
  Wind,
  Scale,
  Calculator,
  BarChart3
} from 'lucide-react';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend,
  AreaChart,
  Area,
  LineChart,
  Line
} from 'recharts';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';
import { BloodPressureReading, Medication, BPReminder, WeightReading, HealthTip } from './types';
import { getBPStatus, formatBP } from './utils';
import { api, ApiError, session, type AiSource } from './services/api';

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const showBrowserNotification = (title: string, options: NotificationOptions) => {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    new Notification(title, options);
  } catch (error) {
    console.warn('Este navegador não conseguiu mostrar a notificação.', error);
  }
};

export default function App() {
  const [user, setUser] = useState<{ id: number; name: string; email: string } | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');

  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('vitaltrack_theme');
    return saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('vitaltrack_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('vitaltrack_theme', 'light');
    }
  }, [darkMode]);

  const [readings, setReadings] = useState<BloodPressureReading[]>([]);
  const [medications, setMedications] = useState<Medication[]>([]);
  const [bpReminders, setBPReminders] = useState<BPReminder[]>([]);
  const [weightReadings, setWeightReadings] = useState<WeightReading[]>([]);
  const [activeTab, setActiveTab] = useState<'bp' | 'meds' | 'tips' | 'weight' | 'history'>('bp');
  const [healthTips, setHealthTips] = useState<HealthTip[]>([]);
  const [isGeneratingTips, setIsGeneratingTips] = useState(false);
  const [tipsError, setTipsError] = useState('');
  const [tipsSource, setTipsSource] = useState<AiSource | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(
    () => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  );
  const [dismissedAlertId, setDismissedAlertId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isMedFormOpen, setIsMedFormOpen] = useState(false);
  const [isBPReminderFormOpen, setIsBPReminderFormOpen] = useState(false);
  const [isWeightFormOpen, setIsWeightFormOpen] = useState(false);
  
  // Medication Form State
  const [medName, setMedName] = useState('');
  const [medDosage, setMedDosage] = useState('');
  const [medTime, setMedTime] = useState('08:00');

  // BP Reminder Form State
  const [bpReminderTime, setBPReminderTime] = useState('08:00');

  // Weight Form State
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');

  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [aiSource, setAiSource] = useState<AiSource | null>(null);
  const [isGeneratingInsight, setIsGeneratingInsight] = useState(false);

  // Form state
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [pulse, setPulse] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (activeTab === 'tips' && healthTips.length === 0 && !isGeneratingTips) {
      generateHealthTips();
    }
  }, [activeTab]);

  const getCategoryIcon = (category: string) => {
    switch (category.toLowerCase()) {
      case 'alimentação': return <Apple className="w-5 h-5" />;
      case 'exercícios': return <Dumbbell className="w-5 h-5" />;
      case 'sono': return <MoonIcon className="w-5 h-5" />;
      case 'estresse': return <Wind className="w-5 h-5" />;
      default: return <Lightbulb className="w-5 h-5" />;
    }
  };
  function resetSession() {
    session.clear();
    setUser(null);
    setReadings([]);
    setMedications([]);
    setBPReminders([]);
    setWeightReadings([]);
    setHealthTips([]);
    setTipsError('');
    setTipsSource(null);
    setAiInsight(null);
    setAiSource(null);
    setDismissedAlertId(null);
    setAuthForm({ name: '', email: '', password: '' });
    setAuthError('');
    setActiveTab('bp');
    setIsFormOpen(false);
    setIsMedFormOpen(false);
    setIsWeightFormOpen(false);
    setIsBPReminderFormOpen(false);
  }

  useEffect(() => {
    const savedUser = session.getUser();
    const token = session.getToken();
    if (savedUser && token) {
      setUser(savedUser);
      fetchReadings();
      fetchMedications();
      fetchBPReminders();
      fetchWeightReadings();
    } else if (savedUser || token) {
      session.clear();
    }
    setIsAuthLoading(false);
  }, []);

  useEffect(() => {
    return session.onSessionExpired(() => resetSession());
  }, []);

  const fetchReadings = async () => {
    try {
      const data = await api.getReadings();
      setReadings(data);
    } catch (error) {
      console.error("Error fetching readings", error);
    }
  };

  const fetchMedications = async () => {
    try {
      const data = await api.getMedications();
      setMedications(data);
    } catch (error) {
      console.error("Error fetching medications", error);
    }
  };

  const fetchBPReminders = async () => {
    try {
      const data = await api.getBPReminders();
      setBPReminders(data);
    } catch (error) {
      console.error("Error fetching BP reminders", error);
    }
  };

  const fetchWeightReadings = async () => {
    try {
      const data = await api.getWeightReadings();
      setWeightReadings(data);
    } catch (error) {
      console.error("Error fetching weight readings", error);
    }
  };

  // Reminder Logic
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      const currentTime = format(now, 'HH:mm');
      const today = format(now, 'yyyy-MM-dd');
      
      // Medication Reminders
      medications.forEach(med => {
        if (med.isActive && med.time === currentTime) {
          const lastTakenDate = med.lastTaken ? format(new Date(med.lastTaken), 'yyyy-MM-dd') : '';
          
          if (lastTakenDate !== today) {
            showBrowserNotification(`Hora do seu remédio: ${med.name}`, {
              body: `Dose: ${med.dosage}`
            });
          }
        }
      });

      // BP Reminders
      bpReminders.forEach(reminder => {
        if (reminder.isActive && reminder.time === currentTime) {
          const lastNotifiedDate = reminder.lastNotified ? format(new Date(reminder.lastNotified), 'yyyy-MM-dd') : '';
          
          if (lastNotifiedDate !== today) {
            if ("Notification" in window && Notification.permission === "granted") {
              showBrowserNotification(`Hora de medir sua pressão!`, {
                body: `Mantenha seu controle em dia.`
              });
              // Update last notified to avoid multiple notifications in the same minute
              markBPReminderAsNotified(reminder);
            }
          }
        }
      });
    }, 60000);

    return () => clearInterval(interval);
  }, [medications, bpReminders]);

  const ensureNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      return false;
    }
    if (Notification.permission !== 'default') {
      setNotificationPermission(Notification.permission);
      return Notification.permission === 'granted';
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      return permission === 'granted';
    } catch {
      return false;
    }
  };

  const markBPReminderAsNotified = async (reminder: BPReminder) => {
    const updated = { ...reminder, lastNotified: Date.now() };
    try {
      await api.updateBPReminder(updated);
      setBPReminders(prev => prev.map(r => r.id === reminder.id ? updated : r));
    } catch (error) {
      console.error("Error updating BP reminder notification time", error);
    }
  };

  const addBPReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const newReminder: BPReminder = {
      id: crypto.randomUUID(),
      time: bpReminderTime,
      isActive: true
    };

    try {
      await ensureNotificationPermission();
      await api.addBPReminder(newReminder);
      setBPReminders(prev => [newReminder, ...prev]);
      setBPReminderTime('08:00');
      setIsBPReminderFormOpen(false);
    } catch (error) {
      alert(errorMessage(error, "Erro ao salvar lembrete"));
    }
  };

  const toggleBPReminder = async (reminder: BPReminder) => {
    const updated = { ...reminder, isActive: !reminder.isActive };
    try {
      if (updated.isActive) await ensureNotificationPermission();
      await api.updateBPReminder(updated);
      setBPReminders(prev => prev.map(r => r.id === reminder.id ? updated : r));
    } catch (error) {
      alert(errorMessage(error, "Erro ao atualizar lembrete"));
    }
  };

  const deleteBPReminder = async (id: string) => {
    try {
      await api.deleteBPReminder(id);
      setBPReminders(prev => prev.filter(r => r.id !== id));
    } catch (error) {
      alert(errorMessage(error, "Erro ao excluir lembrete"));
    }
  };

  const addMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = medName.trim();
    const dosage = medDosage.trim();
    if (!name) {
      alert("Informe o nome do medicamento.");
      return;
    }
    if (!dosage) {
      alert("Informe a dosagem do medicamento.");
      return;
    }

    const newMed: Medication = {
      id: crypto.randomUUID(),
      name,
      dosage,
      time: medTime,
      isActive: true
    };

    try {
      await ensureNotificationPermission();
      await api.addMedication(newMed);
      setMedications(prev => [newMed, ...prev]);
      setMedName('');
      setMedDosage('');
      setMedTime('08:00');
      setIsMedFormOpen(false);
    } catch (error) {
      alert(errorMessage(error, "Erro ao salvar medicamento"));
    }
  };

  const toggleMedication = async (med: Medication) => {
    const updated = { ...med, isActive: !med.isActive };
    try {
      if (updated.isActive) await ensureNotificationPermission();
      await api.updateMedication(updated);
      setMedications(prev => prev.map(m => m.id === med.id ? updated : m));
    } catch (error) {
      alert(errorMessage(error, "Erro ao atualizar medicamento"));
    }
  };

  const markAsTaken = async (med: Medication) => {
    const updated = { ...med, lastTaken: Date.now() };
    try {
      await api.updateMedication(updated);
      setMedications(prev => prev.map(m => m.id === med.id ? updated : m));
    } catch (error) {
      alert(errorMessage(error, "Erro ao marcar como tomado"));
    }
  };

  const deleteMedication = async (id: string) => {
    try {
      await api.deleteMedication(id);
      setMedications(prev => prev.filter(m => m.id !== id));
    } catch (error) {
      alert(errorMessage(error, "Erro ao excluir medicamento"));
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const data = authMode === 'login' 
        ? await api.login({ email: authForm.email, password: authForm.password })
        : await api.register(authForm);
      
      session.save(data.token, data.user);
      setReadings([]);
      setMedications([]);
      setBPReminders([]);
      setWeightReadings([]);
      setHealthTips([]);
      setTipsError('');
      setTipsSource(null);
      setAiInsight(null);
      setAiSource(null);
      setDismissedAlertId(null);
      setActiveTab('bp');
      setAuthForm({ name: '', email: '', password: '' });
      setUser(data.user);
      fetchReadings();
      fetchMedications();
      fetchBPReminders();
      fetchWeightReadings();
    } catch (err) {
      setAuthError(errorMessage(err, "Erro na autenticação"));
    }
  };

  const handleLogout = () => {
    resetSession();
  };

  const addReading = async (e: React.FormEvent) => {
    e.preventDefault();
    const sys = parseInt(systolic, 10);
    const dia = parseInt(diastolic, 10);
    const pul = parseInt(pulse, 10);

    if (!Number.isInteger(sys) || sys < 50 || sys > 300) {
      alert("A pressão sistólica deve estar entre 50 e 300 mmHg.");
      return;
    }
    if (!Number.isInteger(dia) || dia < 30 || dia > 200) {
      alert("A pressão diastólica deve estar entre 30 e 200 mmHg.");
      return;
    }
    if (sys <= dia) {
      alert("A pressão sistólica deve ser maior que a diastólica.");
      return;
    }
    if (!Number.isInteger(pul) || pul < 30 || pul > 250) {
      alert("O pulso deve estar entre 30 e 250 batimentos por minuto.");
      return;
    }

    const newReading: BloodPressureReading = {
      id: crypto.randomUUID(),
      systolic: sys,
      diastolic: dia,
      pulse: pul,
      timestamp: Date.now(),
      notes: notes.trim() || undefined
    };

    try {
      await api.addReading(newReading);
      setReadings(prev => [newReading, ...prev]);
      setSystolic('');
      setDiastolic('');
      setPulse('');
      setNotes('');
      setIsFormOpen(false);
    } catch (error) {
      alert(errorMessage(error, "Erro ao salvar medição"));
    }
  };

  const deleteReading = async (id: string) => {
    try {
      await api.deleteReading(id);
      setReadings(prev => prev.filter(r => r.id !== id));
    } catch (error) {
      alert(errorMessage(error, "Erro ao excluir medição"));
    }
  };

  const addWeightReading = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(weight);
    const hCm = parseFloat(height);
    if (!Number.isFinite(w) || w < 20 || w > 500) {
      alert("O peso deve estar entre 20 e 500 kg.");
      return;
    }
    if (!Number.isFinite(hCm) || hCm < 50 || hCm > 250) {
      alert("A altura deve estar entre 50 e 250 cm.");
      return;
    }
    const h = hCm / 100; // cm to m
    const bmi = w / (h * h);

    const newReading: WeightReading = {
      id: crypto.randomUUID(),
      weight: w,
      height: hCm,
      bmi: parseFloat(bmi.toFixed(1)),
      timestamp: Date.now()
    };

    try {
      const result = await api.addWeightReading(newReading);
      setWeightReadings(prev => [{ ...newReading, bmi: result.bmi }, ...prev]);
      setWeight('');
      setHeight('');
      setIsWeightFormOpen(false);
    } catch (error) {
      alert(errorMessage(error, "Erro ao salvar registro de peso"));
    }
  };

  const deleteWeightReading = async (id: string) => {
    try {
      await api.deleteWeightReading(id);
      setWeightReadings(prev => prev.filter(r => r.id !== id));
    } catch (error) {
      alert(errorMessage(error, "Erro ao excluir registro de peso"));
    }
  };

  const generateHealthTips = async () => {
    setIsGeneratingTips(true);
    setTipsError('');
    try {
      const result = await api.getHealthTips();
      setHealthTips(result.tips);
      setTipsSource(result.source);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      console.error("Error generating health tips:", error);
      setTipsError(errorMessage(error, "Não foi possível gerar as dicas agora."));
    } finally {
      setIsGeneratingTips(false);
    }
  };

  const generateAIInsight = async () => {
    if (readings.length === 0) return;
    
    setIsGeneratingInsight(true);
    try {
      const result = await api.getHealthInsight();
      setAiInsight(result.text);
      setAiSource(result.source);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      console.error("Error generating insight:", error);
      setAiSource(null);
      setAiInsight(errorMessage(error, "Não foi possível gerar o insight agora."));
    } finally {
      setIsGeneratingInsight(false);
    }
  };

  const openQuickAdd = () => {
    if (activeTab === 'weight') {
      setIsWeightFormOpen(true);
      return;
    }
    if (activeTab === 'meds') {
      setIsMedFormOpen(true);
      return;
    }
    if (activeTab !== 'bp') setActiveTab('bp');
    setIsFormOpen(true);
  };

  const stats = useMemo(() => {
    if (readings.length === 0) return null;
    const latest = readings[0];
    const avgSystolic = Math.round(readings.reduce((acc, r) => acc + r.systolic, 0) / readings.length);
    const avgDiastolic = Math.round(readings.reduce((acc, r) => acc + r.diastolic, 0) / readings.length);
    const avgPulse = Math.round(readings.reduce((acc, r) => acc + r.pulse, 0) / readings.length);
    
    return { latest, avgSystolic, avgDiastolic, avgPulse };
  }, [readings]);

  const chartData = useMemo(() => {
    return [...readings].reverse().map(r => ({
      name: format(r.timestamp, 'dd/MM'),
      systolic: r.systolic,
      diastolic: r.diastolic,
      pulse: r.pulse,
      fullDate: format(r.timestamp, 'PPp', { locale: ptBR })
    }));
  }, [readings]);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <Activity className="w-8 h-8 text-red-500 animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen premium-gradient flex items-center justify-center p-4 transition-colors duration-300">
        <div className="absolute top-4 right-4">
          <button 
            onClick={() => setDarkMode(!darkMode)}
            className="p-2 text-white/50 hover:text-white transition-colors bg-white/10 backdrop-blur-md rounded-full border border-white/10 shadow-lg"
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md premium-card overflow-hidden"
        >
          <div className="p-8">
            <div className="flex flex-col items-center mb-8">
              <motion.div 
                animate={{ scale: [1, 1.1, 1] }}
                transition={{ duration: 2, repeat: Infinity }}
                className="bg-red-500 p-4 rounded-3xl mb-4 shadow-2xl shadow-red-500/40"
              >
                <Heart className="w-10 h-10 text-white" />
              </motion.div>
              <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">VitalTrack</h1>
              <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">Controle de Pressão Arterial</p>
            </div>

            <div className="flex bg-slate-100 dark:bg-white/5 p-1.5 rounded-2xl mb-8 neumorph-inset">
              <button 
                onClick={() => setAuthMode('login')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-xl transition-all ${authMode === 'login' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-lg' : 'text-slate-500 dark:text-slate-400'}`}
              >
                Entrar
              </button>
              <button 
                onClick={() => setAuthMode('register')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-xl transition-all ${authMode === 'register' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-lg' : 'text-slate-500 dark:text-slate-400'}`}
              >
                Cadastrar
              </button>
            </div>

            <form onSubmit={handleAuth} className="space-y-5">
              {authMode === 'register' && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Nome Completo</label>
                  <div className="relative">
                    <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                    <input 
                      type="text" 
                      required
                      minLength={2}
                      maxLength={100}
                      placeholder="Seu nome"
                      value={authForm.name}
                      onChange={(e) => setAuthForm({...authForm, name: e.target.value})}
                      className="w-full bg-slate-50 dark:bg-white/5 border border-transparent dark:border-white/5 rounded-2xl p-3.5 pl-11 text-sm focus:ring-2 focus:ring-red-500 text-slate-900 dark:text-white transition-all neumorph-inset"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">E-mail</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                  <input 
                    type="email" 
                    required
                    maxLength={254}
                    autoComplete="email"
                    placeholder="seu@email.com"
                    value={authForm.email}
                    onChange={(e) => setAuthForm({...authForm, email: e.target.value})}
                    className="w-full bg-slate-50 dark:bg-white/5 border border-transparent dark:border-white/5 rounded-2xl p-3.5 pl-11 text-sm focus:ring-2 focus:ring-red-500 text-slate-900 dark:text-white transition-all neumorph-inset"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Senha</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                  <input 
                    type="password" 
                    required
                    minLength={authMode === 'register' ? 8 : undefined}
                    maxLength={128}
                    autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                    placeholder="••••••••"
                    value={authForm.password}
                    onChange={(e) => setAuthForm({...authForm, password: e.target.value})}
                    className="w-full bg-slate-50 dark:bg-white/5 border border-transparent dark:border-white/5 rounded-2xl p-3.5 pl-11 text-sm focus:ring-2 focus:ring-red-500 text-slate-900 dark:text-white transition-all neumorph-inset"
                  />
                </div>
                {authMode === 'register' && (
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 ml-1">Use pelo menos 8 caracteres.</p>
                )}
              </div>

              {authError && (
                <motion.div 
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="bg-red-50 dark:bg-red-900/20 text-red-500 dark:text-red-400 p-4 rounded-2xl text-xs font-medium flex items-center gap-2 border border-red-100 dark:border-red-900/30"
                >
                  <AlertCircle className="w-4 h-4" />
                  {authError}
                </motion.div>
              )}

              <button 
                type="submit"
                className="w-full bg-red-500 text-white py-4 rounded-2xl font-bold text-sm glow-button shadow-xl shadow-red-500/20 flex items-center justify-center gap-2"
              >
                {authMode === 'login' ? 'Entrar' : 'Criar Conta'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-20 transition-colors duration-300">
      {/* Header */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 px-4 py-4 transition-colors duration-300">
        <div className="max-w-4xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className="bg-red-500 p-2 rounded-xl">
              <Heart className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white leading-tight">VitalTrack</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium uppercase tracking-wider">Olá, {user.name.split(' ')[0]}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
              title={darkMode ? "Modo Claro" : "Modo Escuro"}
            >
              {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <button 
              onClick={handleLogout}
              className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
              title="Sair"
            >
              <LogOut className="w-5 h-5" />
            </button>
            <button 
              onClick={openQuickAdd}
              title="Novo registro"
              className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 p-2 rounded-full hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors shadow-lg shadow-slate-200 dark:shadow-none"
            >
              <Plus className="w-6 h-6" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Tab Switcher */}
        <div className="flex bg-white dark:bg-zinc-900/80 backdrop-blur-xl p-1.5 rounded-3xl border border-slate-200 dark:border-white/5 shadow-xl overflow-x-auto no-scrollbar">
          <button 
            onClick={() => setActiveTab('bp')}
            className={`flex-1 min-w-[100px] py-3 text-xs font-bold rounded-2xl transition-all flex items-center justify-center gap-2 ${activeTab === 'bp' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xl' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'}`}
          >
            <Activity className="w-4 h-4" />
            Pressão
          </button>
          <button 
            onClick={() => setActiveTab('weight')}
            className={`flex-1 min-w-[100px] py-3 text-xs font-bold rounded-2xl transition-all flex items-center justify-center gap-2 ${activeTab === 'weight' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xl' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'}`}
          >
            <Scale className="w-4 h-4" />
            Peso & IMC
          </button>
          <button 
            onClick={() => setActiveTab('meds')}
            className={`flex-1 min-w-[100px] py-3 text-xs font-bold rounded-2xl transition-all flex items-center justify-center gap-2 ${activeTab === 'meds' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xl' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'}`}
          >
            <Bell className="w-4 h-4" />
            Lembretes
          </button>
          <button 
            onClick={() => setActiveTab('history')}
            className={`flex-1 min-w-[100px] py-3 text-xs font-bold rounded-2xl transition-all flex items-center justify-center gap-2 ${activeTab === 'history' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xl' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'}`}
          >
            <BarChart3 className="w-4 h-4" />
            Histórico
          </button>
          <button 
            onClick={() => setActiveTab('tips')}
            className={`flex-1 min-w-[100px] py-3 text-xs font-bold rounded-2xl transition-all flex items-center justify-center gap-2 ${activeTab === 'tips' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xl' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'}`}
          >
            <Sparkles className="w-4 h-4" />
            Dicas IA
          </button>
        </div>

        {activeTab === 'bp' ? (
          readings.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
            <div className="bg-slate-100 dark:bg-zinc-900 p-8 rounded-full neumorph-inset">
              <Activity className="w-16 h-16 text-slate-400 dark:text-slate-600" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Nenhuma leitura ainda</h2>
              <p className="text-slate-500 dark:text-slate-400 max-w-xs mx-auto text-sm">Comece adicionando sua primeira medição de pressão arterial para ver as tendências.</p>
            </div>
            <button 
              onClick={() => setIsFormOpen(true)}
              className="bg-red-500 text-white px-8 py-4 rounded-2xl font-bold hover:bg-red-600 transition-all active:scale-95 shadow-xl shadow-red-500/20"
            >
              Adicionar Medição
            </button>
          </div>
        ) : (
          <>
            {/* Stats Overview */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="premium-card p-6 neumorph-flat transition-colors"
              >
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Última</span>
                  <Activity className="w-5 h-5 text-red-500" />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-slate-900 dark:text-white tracking-tighter">{stats?.latest.systolic}</span>
                  <span className="text-slate-300 dark:text-slate-700 font-light text-2xl">/</span>
                  <span className="text-4xl font-bold text-slate-900 dark:text-white tracking-tighter">{stats?.latest.diastolic}</span>
                  <span className="text-[10px] text-slate-400 ml-1 font-mono uppercase">mmHg</span>
                </div>
                <div className={`mt-4 inline-flex px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${getBPStatus(stats?.latest.systolic || 0, stats?.latest.diastolic || 0).bg} ${getBPStatus(stats?.latest.systolic || 0, stats?.latest.diastolic || 0).color} dark:bg-opacity-20`}>
                  {getBPStatus(stats?.latest.systolic || 0, stats?.latest.diastolic || 0).label}
                </div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="premium-card p-6 neumorph-flat transition-colors"
              >
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Média Geral</span>
                  <TrendingUp className="w-5 h-5 text-blue-500" />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-slate-900 dark:text-white tracking-tighter">{stats?.avgSystolic}</span>
                  <span className="text-slate-300 dark:text-slate-700 font-light text-2xl">/</span>
                  <span className="text-4xl font-bold text-slate-900 dark:text-white tracking-tighter">{stats?.avgDiastolic}</span>
                  <span className="text-[10px] text-slate-400 ml-1 font-mono uppercase">mmHg</span>
                </div>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-4 font-medium uppercase tracking-wider">Baseado em {readings.length} registros</p>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="premium-card p-6 neumorph-flat transition-colors group"
              >
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Pulso Médio</span>
                  <Heart className="w-5 h-5 text-emerald-500 animate-pulse-heart" />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-slate-900 dark:text-white tracking-tighter">{stats?.avgPulse}</span>
                  <span className="text-[10px] text-slate-400 ml-1 font-mono uppercase">BPM</span>
                </div>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-4 font-medium uppercase tracking-wider">Frequência cardíaca</p>
              </motion.div>
            </div>

            {/* AI Insights Section */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="premium-gradient rounded-[32px] p-8 text-white shadow-2xl shadow-slate-900/20 overflow-hidden relative"
            >
              <div className="relative z-10">
                <div className="flex items-center gap-3 mb-6 flex-wrap">
                  <div className="bg-white/10 backdrop-blur-md p-2 rounded-xl border border-white/10">
                    <Brain className="w-6 h-6" />
                  </div>
                  <h3 className="font-bold text-xl tracking-tight">VitalIA Insights</h3>
                  {aiInsight && aiSource && (
                    <span className="ml-auto text-[10px] font-bold uppercase tracking-widest bg-white/10 border border-white/10 px-3 py-1.5 rounded-full">
                      {aiSource === 'gemini' ? 'Google Gemini' : 'Análise local'}
                    </span>
                  )}
                </div>
                
                {aiInsight ? (
                  <div className="space-y-6">
                    <p className="text-white/90 leading-relaxed text-sm font-medium whitespace-pre-line">
                      {aiInsight}
                    </p>
                    {aiSource === 'local' && (
                      <p className="text-[11px] text-white/60 font-medium">
                        Gerada localmente pelo VitalTrack com base nos seus registros, sem chave de API e sem enviar dados para fora.
                      </p>
                    )}
                    <button 
                      onClick={generateAIInsight}
                      disabled={isGeneratingInsight}
                      className="text-[10px] font-bold uppercase tracking-widest bg-white/10 hover:bg-white/20 border border-white/10 px-6 py-3 rounded-xl transition-all disabled:opacity-50"
                    >
                      {isGeneratingInsight ? 'Analisando...' : 'Atualizar Insight'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <p className="text-white/80 text-sm font-medium">
                      A VitalIA analisa suas tendências cardíacas para fornecer orientações personalizadas e preventivas. O resumo é gerado na hora, sem precisar configurar nada.
                    </p>
                    <button 
                      onClick={generateAIInsight}
                      disabled={isGeneratingInsight}
                      className="bg-white text-slate-900 px-8 py-3.5 rounded-2xl font-bold text-sm hover:bg-slate-100 transition-all active:scale-95 disabled:opacity-50 shadow-xl"
                    >
                      {isGeneratingInsight ? 'Processando...' : 'Gerar Insight IA'}
                    </button>
                  </div>
                )}
              </div>
              <div className="absolute -right-20 -bottom-20 w-64 h-64 bg-red-500/20 rounded-full blur-3xl"></div>
              <div className="absolute -left-20 -top-20 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl"></div>
            </motion.div>

            {/* Chart Section */}
            <div className="premium-card p-8 neumorph-flat transition-colors">
              <div className="flex items-center justify-between mb-8">
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-3">
                  <div className="bg-blue-50 dark:bg-white/5 p-2 rounded-xl">
                    <TrendingUp className="w-5 h-5 text-blue-500" />
                  </div>
                  Tendências de Pressão
                </h3>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="colorSys" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.2}/>
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorDia" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2}/>
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? "rgba(255,255,255,0.05)" : "#f1f5f9"} />
                    <XAxis 
                      dataKey="name" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fill: darkMode ? '#64748b' : '#94a3b8', fontWeight: 600 }}
                      dy={10}
                    />
                    <YAxis 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fill: darkMode ? '#64748b' : '#94a3b8', fontWeight: 600 }}
                      domain={['dataMin - 10', 'dataMax + 10']}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: darkMode ? '#18181b' : '#ffffff',
                        borderRadius: '20px', 
                        border: 'none', 
                        boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)',
                        padding: '12px'
                      }}
                      labelStyle={{ fontWeight: 'bold', marginBottom: '8px', color: darkMode ? '#f8fafc' : '#0f172a' }}
                      itemStyle={{ fontSize: '12px', fontWeight: 500 }}
                    />
                    <Legend iconType="circle" wrapperStyle={{ paddingTop: '30px', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '1px' }} />
                    <Area 
                      type="monotone" 
                      dataKey="systolic" 
                      name="Sistólica" 
                      stroke="#ef4444" 
                      strokeWidth={4}
                      fillOpacity={1} 
                      fill="url(#colorSys)" 
                      animationDuration={2000}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="diastolic" 
                      name="Diastólica" 
                      stroke="#3b82f6" 
                      strokeWidth={4}
                      fillOpacity={1} 
                      fill="url(#colorDia)" 
                      animationDuration={2000}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )
      ) : activeTab === 'weight' ? (
        /* Peso & IMC Tab Content */
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="premium-card p-8 neumorph-flat"
            >
              <div className="flex justify-between items-start mb-4">
                <div className="bg-emerald-50 dark:bg-emerald-500/10 p-3 rounded-2xl">
                  <Scale className="w-6 h-6 text-emerald-500" />
                </div>
                <button 
                  onClick={() => setIsWeightFormOpen(true)}
                  className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest hover:underline"
                >
                  + Registrar
                </button>
              </div>
              <h3 className="text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-widest mb-1">Peso Atual</h3>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-bold text-slate-900 dark:text-white tracking-tighter">
                  {weightReadings[0]?.weight ?? '--'}
                </span>
                <span className="text-slate-400 font-bold">kg</span>
              </div>
              {weightReadings.length > 1 && (
                <div className="mt-4 flex items-center gap-2 text-xs font-bold">
                  <TrendingUp className={`w-4 h-4 ${weightReadings[0].weight < weightReadings[1].weight ? 'text-emerald-500' : 'text-red-500 rotate-180'}`} />
                  <span className={weightReadings[0].weight < weightReadings[1].weight ? 'text-emerald-500' : 'text-red-500'}>
                    {Math.abs(weightReadings[0].weight - weightReadings[1].weight).toFixed(1)}kg desde o último
                  </span>
                </div>
              )}
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="premium-card p-8 neumorph-flat"
            >
              <div className="flex justify-between items-start mb-4">
                <div className="bg-blue-50 dark:bg-blue-500/10 p-3 rounded-2xl">
                  <Calculator className="w-6 h-6 text-blue-500" />
                </div>
              </div>
              <h3 className="text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-widest mb-1">Seu IMC</h3>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-bold text-slate-900 dark:text-white tracking-tighter">
                  {weightReadings[0]?.bmi ?? '--'}
                </span>
              </div>
              <div className="mt-4">
                <div className="h-2 w-full bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden flex">
                  <div className="h-full bg-blue-400" style={{ width: '18.5%' }}></div>
                  <div className="h-full bg-emerald-400" style={{ width: '25%' }}></div>
                  <div className="h-full bg-yellow-400" style={{ width: '30%' }}></div>
                  <div className="h-full bg-red-400" style={{ width: '26.5%' }}></div>
                </div>
                <div className="flex justify-between mt-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                  <span>Baixo</span>
                  <span>Ideal</span>
                  <span>Sobrep.</span>
                  <span>Obes.</span>
                </div>
              </div>
            </motion.div>
          </div>

          <div className="premium-card p-8 neumorph-flat">
            <h3 className="font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2">
              <History className="w-5 h-5 text-slate-400" />
              Histórico de Peso
            </h3>
            {weightReadings.length === 0 ? (
              <p className="text-center py-10 text-slate-400 text-sm">Nenhum registro de peso ainda.</p>
            ) : (
              <div className="space-y-4">
                {weightReadings.map(r => (
                  <div key={r.id} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-transparent hover:border-slate-200 dark:hover:border-white/10 transition-all">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-white dark:bg-zinc-800 flex items-center justify-center shadow-sm">
                        <Scale className="w-5 h-5 text-emerald-500" />
                      </div>
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">{r.weight} kg</p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{format(r.timestamp, 'dd MMM, yyyy', { locale: ptBR })}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">IMC: {r.bmi}</p>
                      </div>
                      <button 
                        onClick={() => deleteWeightReading(r.id)}
                        className="p-2 text-slate-300 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'history' ? (
        /* Histórico Tab Content */
        <div className="space-y-6">
          <div className="premium-card p-8 neumorph-flat">
            <div className="flex items-center justify-between mb-8">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-3">
                <div className="bg-red-50 dark:bg-white/5 p-2 rounded-xl">
                  <BarChart3 className="w-5 h-5 text-red-500" />
                </div>
                Evolução da Pressão
              </h3>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? "rgba(255,255,255,0.05)" : "#f1f5f9"} />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fill: darkMode ? '#64748b' : '#94a3b8', fontWeight: 600 }}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fill: darkMode ? '#64748b' : '#94a3b8', fontWeight: 600 }}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: darkMode ? '#18181b' : '#ffffff',
                      borderRadius: '20px', 
                      border: 'none', 
                      boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)'
                    }}
                  />
                  <Line type="monotone" dataKey="systolic" stroke="#ef4444" strokeWidth={4} dot={{ r: 4, fill: '#ef4444', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6 }} />
                  <Line type="monotone" dataKey="diastolic" stroke="#3b82f6" strokeWidth={4} dot={{ r: 4, fill: '#3b82f6', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="font-bold text-slate-900 dark:text-white px-2 flex items-center gap-2">
              <History className="w-5 h-5 text-slate-400" />
              Todos os Registros
            </h3>
            <div className="space-y-3">
              {readings.map((reading) => (
                <motion.div 
                  key={reading.id}
                  className="premium-card p-5 neumorph-flat flex items-center justify-between group"
                >
                  <div className="flex items-center gap-5">
                    <div className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center ${getBPStatus(reading.systolic, reading.diastolic).bg} dark:bg-opacity-20 shadow-inner`}>
                      <span className={`text-sm font-bold ${getBPStatus(reading.systolic, reading.diastolic).color}`}>
                        {reading.systolic}
                      </span>
                      <div className={`w-6 h-[1px] ${getBPStatus(reading.systolic, reading.diastolic).color} opacity-30 my-1`}></div>
                      <span className={`text-sm font-bold ${getBPStatus(reading.systolic, reading.diastolic).color}`}>
                        {reading.diastolic}
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="text-lg font-bold text-slate-900 dark:text-white">{formatBP(reading.systolic, reading.diastolic)}</span>
                        <div className={`px-2 py-0.5 rounded-full text-[8px] font-bold uppercase tracking-widest ${getBPStatus(reading.systolic, reading.diastolic).bg} ${getBPStatus(reading.systolic, reading.diastolic).color} dark:bg-opacity-20`}>
                          {getBPStatus(reading.systolic, reading.diastolic).label}
                        </div>
                      </div>
                      <div className="flex items-center gap-4 mt-1.5">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {format(reading.timestamp, 'dd MMM, yyyy', { locale: ptBR })}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {format(reading.timestamp, 'HH:mm')}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest flex items-center gap-1">
                          <Heart className="w-3 h-3" /> {reading.pulse} BPM
                        </span>
                      </div>
                    </div>
                  </div>
                  <button 
                    onClick={() => deleteReading(reading.id)}
                    className="p-3 text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-2xl transition-all"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      ) : activeTab === 'meds' ? (
        /* Lembretes Tab Content */
          <div className="space-y-8">
            {notificationPermission !== 'granted' && (
              <div className="premium-card p-5 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
                <div className="flex items-start gap-3">
                  <Bell className="w-5 h-5 text-indigo-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                    {notificationPermission === 'denied'
                      ? 'As notificações estão bloqueadas neste navegador. Libere nas configurações do site para receber os avisos.'
                      : notificationPermission === 'unsupported'
                        ? 'Este navegador não oferece notificações. Os lembretes continuam salvos, mas os avisos só aparecem aqui dentro.'
                        : 'Ative as notificações para ser avisado no horário dos lembretes. O site precisa estar aberto para o aviso tocar.'}
                  </p>
                </div>
                {notificationPermission === 'default' && (
                  <button
                    onClick={() => { void ensureNotificationPermission(); }}
                    className="shrink-0 text-xs font-bold uppercase tracking-widest px-4 py-2.5 rounded-xl bg-indigo-500 text-white hover:bg-indigo-600 transition-colors"
                  >
                    Ativar notificações
                  </button>
                )}
              </div>
            )}

            {/* BP Reminders Section */}
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Activity className="w-5 h-5 text-red-500" />
                  Lembretes de Medição
                </h3>
                <button 
                  onClick={() => setIsBPReminderFormOpen(true)}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline uppercase tracking-widest"
                >
                  + Novo Lembrete
                </button>
              </div>
              
              {bpReminders.length === 0 ? (
                <div className="premium-card p-12 neumorph-inset text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum lembrete de medição configurado.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {bpReminders.map((reminder) => (
                    <motion.div 
                      key={reminder.id}
                      layout
                      className={`premium-card p-6 neumorph-flat ${reminder.isActive ? '' : 'opacity-60'} flex items-center justify-between group transition-all`}
                    >
                      <div className="flex items-center gap-4">
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${reminder.isActive ? 'bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400' : 'bg-slate-50 dark:bg-white/5 text-slate-400'}`}>
                          <Clock className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="font-bold text-2xl text-slate-900 dark:text-white tracking-tight">{reminder.time}</p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-widest">Medir Pressão</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={() => toggleBPReminder(reminder)}
                          className={`p-3 rounded-2xl transition-all ${reminder.isActive ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-500/10' : 'text-slate-400 bg-slate-50 dark:bg-white/5'}`}
                        >
                          <Bell className={`w-5 h-5 ${reminder.isActive ? 'fill-indigo-500' : ''}`} />
                        </button>
                        <button 
                          onClick={() => deleteBPReminder(reminder.id)}
                          className="p-3 text-slate-300 hover:text-red-500 rounded-2xl transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            {/* Medications Section */}
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Pill className="w-5 h-5 text-indigo-500" />
                  Medicamentos
                </h3>
                <button 
                  onClick={() => setIsMedFormOpen(true)}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline uppercase tracking-widest"
                >
                  + Novo Remédio
                </button>
              </div>

              {medications.length === 0 ? (
                <div className="premium-card p-12 neumorph-inset text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum medicamento configurado.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  <AnimatePresence initial={false}>
                    {medications.map((med) => (
                      <motion.div 
                        key={med.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className={`premium-card p-6 neumorph-flat ${med.isActive ? '' : 'opacity-60'} flex items-center justify-between group transition-all`}
                      >
                        <div className="flex items-center gap-5">
                          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${med.isActive ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' : 'bg-slate-50 dark:bg-white/5 text-slate-400'}`}>
                            <Pill className="w-7 h-7" />
                          </div>
                          <div>
                            <div className="flex items-center gap-3">
                              <h4 className="font-bold text-lg text-slate-900 dark:text-white">{med.name}</h4>
                              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300 dark:text-slate-700">•</span>
                              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{med.dosage}</span>
                            </div>
                            <div className="flex items-center gap-4 mt-1.5">
                              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                <Timer className="w-4 h-4 text-indigo-500" /> {med.time}
                              </span>
                              {med.lastTaken && format(med.lastTaken, 'yyyy-MM-dd') === format(Date.now(), 'yyyy-MM-dd') && (
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-widest flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> Tomado hoje às {format(med.lastTaken, 'HH:mm')}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <button 
                            onClick={() => markAsTaken(med)}
                            disabled={!med.isActive}
                            className={`px-6 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2 ${med.isActive ? 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-lg shadow-emerald-500/20' : 'bg-slate-100 dark:bg-white/5 text-slate-400 cursor-not-allowed'}`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Tomar
                          </button>
                          <button 
                            onClick={() => toggleMedication(med)}
                            className={`p-3 rounded-2xl transition-all ${med.isActive ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-500/10' : 'text-slate-400 bg-slate-50 dark:bg-white/5'}`}
                            title={med.isActive ? "Desativar Lembrete" : "Ativar Lembrete"}
                          >
                            <Bell className={`w-5 h-5 ${med.isActive ? 'fill-indigo-500 text-indigo-500' : ''}`} />
                          </button>
                          <button 
                            onClick={() => deleteMedication(med.id)}
                            className="p-3 text-slate-300 hover:text-red-500 rounded-2xl transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Health Tips Tab Content */
          <div className="space-y-8">
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Dicas de Saúde</h2>
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Personalizadas pela VitalIA para você</p>
                {tipsSource && (
                  <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-500 dark:text-indigo-400 mt-1.5">
                    {tipsSource === 'gemini' ? 'Geradas pelo Google Gemini' : 'Análise local do VitalTrack'}
                  </p>
                )}
              </div>
              <button 
                onClick={generateHealthTips}
                disabled={isGeneratingTips}
                className="p-3 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-2xl hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-all disabled:opacity-50 shadow-lg"
                title="Atualizar Dicas"
              >
                <Sparkles className={`w-6 h-6 ${isGeneratingTips ? 'animate-pulse' : ''}`} />
              </button>
            </div>

            {tipsError && (
              <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 p-4 rounded-2xl text-xs font-bold flex items-center gap-2 border border-red-100 dark:border-red-900/30">
                <AlertCircle className="w-4 h-4 shrink-0" /> {tipsError}
              </div>
            )}

            {isGeneratingTips && healthTips.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 space-y-6">
                <div className="w-16 h-16 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-slate-500 dark:text-slate-400 font-bold uppercase tracking-widest text-xs">VitalIA está preparando suas dicas...</p>
              </div>
            ) : healthTips.length === 0 ? (
              <div className="premium-card p-20 neumorph-inset text-center space-y-6">
                <div className="bg-slate-50 dark:bg-white/5 w-20 h-20 rounded-full flex items-center justify-center mx-auto neumorph-flat">
                  <Sparkles className="w-10 h-10 text-slate-300 dark:text-slate-600" />
                </div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">Clique no botão acima para gerar suas dicas personalizadas.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6">
                {healthTips.map((tip, idx) => (
                  <motion.div 
                    key={idx}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.1 }}
                    className="premium-card p-8 neumorph-flat group hover:scale-[1.01] transition-all"
                  >
                    <div className="flex items-start gap-6">
                      <div className="w-16 h-16 rounded-[24px] bg-slate-50 dark:bg-white/5 flex items-center justify-center text-indigo-600 dark:text-indigo-400 neumorph-flat group-hover:scale-110 transition-transform">
                        {getCategoryIcon(tip.category)}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-500 dark:text-indigo-400">{tip.category}</span>
                        </div>
                        <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3 tracking-tight">{tip.title}</h3>
                        <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed font-medium">{tip.content}</p>
                      </div>
                    </div>
                  </motion.div>
                ))}
                
                <div className="bg-indigo-50 dark:bg-indigo-500/5 p-8 rounded-[32px] border border-indigo-100 dark:border-indigo-500/20 neumorph-inset">
                  <div className="flex items-center gap-3 mb-3">
                    <AlertCircle className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                    <h4 className="font-bold text-indigo-900 dark:text-indigo-100 text-sm uppercase tracking-widest">Aviso Importante</h4>
                  </div>
                  <p className="text-indigo-700 dark:text-indigo-300 text-xs leading-relaxed font-medium">
                    As dicas geradas pela VitalIA são baseadas em diretrizes gerais de saúde e nos seus dados registrados. Elas não substituem o aconselhamento médico profissional. Sempre consulte seu médico antes de fazer mudanças significativas em sua dieta ou rotina de exercícios.
                  </p>
                  {tipsSource === 'local' && (
                    <p className="text-indigo-700 dark:text-indigo-300 text-xs leading-relaxed font-medium mt-2">
                      Estas dicas foram montadas localmente pelo VitalTrack com regras de saúde e os seus registros, sem chave de API e sem enviar seus dados para serviços externos.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Add Reading Modal */}
      <AnimatePresence>
        {isFormOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsFormOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, y: 100, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 100, scale: 0.95 }}
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border-t border-slate-200 dark:border-slate-800"
            >
              <div className="p-8">
                <div className="flex justify-between items-center mb-8">
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Nova Medição</h2>
                  <button 
                    onClick={() => setIsFormOpen(false)}
                    className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors"
                  >
                    <ChevronRight className="w-6 h-6 rotate-90 text-slate-400 dark:text-slate-500" />
                  </button>
                </div>

                <form onSubmit={addReading} className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Sistólica</label>
                      <div className="relative">
                        <input 
                          type="number" 
                          required
                          min={50}
                          max={300}
                          step={1}
                          inputMode="numeric"
                          placeholder="120"
                          value={systolic}
                          onChange={(e) => setSystolic(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-xl font-bold focus:ring-2 focus:ring-red-500 transition-all text-slate-900 dark:text-white neumorph-inset"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-300 dark:text-slate-600 uppercase">mmHg</span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Diastólica</label>
                      <div className="relative">
                        <input 
                          type="number" 
                          required
                          min={30}
                          max={200}
                          step={1}
                          inputMode="numeric"
                          placeholder="80"
                          value={diastolic}
                          onChange={(e) => setDiastolic(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-xl font-bold focus:ring-2 focus:ring-blue-500 transition-all text-slate-900 dark:text-white neumorph-inset"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-300 dark:text-slate-600 uppercase">mmHg</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Pulso (Frequência)</label>
                    <div className="relative">
                      <input 
                        type="number" 
                        required
                        min={30}
                        max={250}
                        step={1}
                        inputMode="numeric"
                        placeholder="72"
                        value={pulse}
                        onChange={(e) => setPulse(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-xl font-bold focus:ring-2 focus:ring-emerald-500 transition-all text-slate-900 dark:text-white neumorph-inset"
                      />
                      <Heart className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Notas (Opcional)</label>
                    <textarea 
                      maxLength={500}
                      placeholder="Ex: Após exercício, em jejum..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-sm focus:ring-2 focus:ring-slate-400 dark:focus:ring-slate-600 transition-all placeholder:text-slate-300 dark:placeholder:text-slate-700 text-slate-900 dark:text-white min-h-[100px] resize-none neumorph-inset"
                    />
                  </div>

                  <button 
                    type="submit"
                    className="w-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-4 rounded-2xl font-bold text-lg hover:bg-slate-800 dark:hover:bg-slate-100 transition-all active:scale-[0.98] shadow-xl shadow-slate-200 dark:shadow-none"
                  >
                    Salvar Registro
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Alert for High Readings */}
      <AnimatePresence>
        {stats && dismissedAlertId !== stats.latest.id && (stats.latest.systolic >= 140 || stats.latest.diastolic >= 90) && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            className="fixed bottom-6 left-4 right-4 z-40"
          >
            <div className="bg-red-500 text-white p-4 rounded-2xl shadow-2xl flex items-center gap-3 border border-red-400">
              <AlertCircle className="w-6 h-6 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-bold">Atenção: Pressão Elevada</p>
                <p className="text-[10px] opacity-90 leading-tight">Sua última leitura indica hipertensão. Considere descansar e monitorar novamente em breve. Se persistir, consulte um médico.</p>
              </div>
              <button 
                onClick={() => setDismissedAlertId(stats.latest.id)} 
                title="Fechar aviso"
                aria-label="Fechar aviso de pressão elevada"
                className="p-1 hover:bg-white/20 rounded-lg"
              >
                <ChevronRight className="w-5 h-5 rotate-45" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Add Medication Modal */}
      <AnimatePresence>
        {isMedFormOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMedFormOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, y: 100, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 100, scale: 0.95 }}
              className="relative w-full max-w-md premium-card overflow-hidden"
            >
              <div className="p-8">
                <div className="flex justify-between items-center mb-8">
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Novo Medicamento</h2>
                  <button 
                    onClick={() => setIsMedFormOpen(false)}
                    className="p-2 hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors"
                  >
                    <ChevronRight className="w-6 h-6 rotate-90 text-slate-400 dark:text-slate-500" />
                  </button>
                </div>

                <form onSubmit={addMedication} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Nome do Remédio</label>
                    <div className="relative">
                      <input 
                        type="text" 
                        required
                        maxLength={100}
                        placeholder="Ex: Losartana"
                        value={medName}
                        onChange={(e) => setMedName(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-lg font-bold focus:ring-2 focus:ring-indigo-500 transition-all placeholder:text-slate-200 dark:placeholder:text-slate-700 text-slate-900 dark:text-white neumorph-inset"
                      />
                      <Pill className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Dosagem</label>
                    <div className="relative">
                      <input 
                        type="text" 
                        required
                        maxLength={80}
                        placeholder="Ex: 50mg"
                        value={medDosage}
                        onChange={(e) => setMedDosage(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-lg font-bold focus:ring-2 focus:ring-indigo-500 transition-all placeholder:text-slate-200 dark:placeholder:text-slate-700 text-slate-900 dark:text-white neumorph-inset"
                      />
                      <Pill className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Horário</label>
                    <div className="relative">
                      <input 
                        type="time" 
                        required
                        value={medTime}
                        onChange={(e) => setMedTime(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-lg font-bold focus:ring-2 focus:ring-indigo-500 transition-all text-slate-900 dark:text-white neumorph-inset"
                      />
                      <Clock className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </div>

                  <button 
                    type="submit"
                    className="w-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-4 rounded-2xl font-bold text-lg hover:bg-slate-800 dark:hover:bg-slate-100 transition-all active:scale-[0.98] shadow-xl shadow-slate-200 dark:shadow-none"
                  >
                    Salvar Medicamento
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Weight Modal */}
      <AnimatePresence>
        {isWeightFormOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsWeightFormOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, y: 100, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 100, scale: 0.95 }}
              className="relative w-full max-w-md premium-card overflow-hidden"
            >
              <div className="p-8">
                <div className="flex justify-between items-center mb-8">
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Novo Registro</h2>
                  <button 
                    onClick={() => setIsWeightFormOpen(false)}
                    className="p-2 hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors"
                  >
                    <ChevronRight className="w-6 h-6 rotate-90 text-slate-400 dark:text-slate-500" />
                  </button>
                </div>

                <form onSubmit={addWeightReading} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Peso Atual (kg)</label>
                    <div className="relative">
                      <input 
                        type="number" 
                        step="0.1"
                        min={20}
                        max={500}
                        inputMode="decimal"
                        required
                        placeholder="70.5"
                        value={weight}
                        onChange={(e) => setWeight(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-xl font-bold focus:ring-2 focus:ring-emerald-500 transition-all text-slate-900 dark:text-white neumorph-inset"
                      />
                      <Scale className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Altura (cm)</label>
                    <div className="relative">
                      <input 
                        type="number" 
                        min={50}
                        max={250}
                        step="1"
                        inputMode="numeric"
                        required
                        placeholder="175"
                        value={height}
                        onChange={(e) => setHeight(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-xl font-bold focus:ring-2 focus:ring-blue-500 transition-all text-slate-900 dark:text-white neumorph-inset"
                      />
                      <TrendingUp className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </div>

                  <button 
                    type="submit"
                    className="w-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-4 rounded-2xl font-bold text-lg hover:bg-slate-800 dark:hover:bg-slate-100 transition-all active:scale-[0.98] shadow-xl shadow-slate-200 dark:shadow-none"
                  >
                    Salvar Registro
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add BP Reminder Modal */}
      <AnimatePresence>
        {isBPReminderFormOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsBPReminderFormOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, y: 100, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 100, scale: 0.95 }}
              className="relative w-full max-w-md premium-card overflow-hidden"
            >
              <div className="p-8">
                <div className="flex justify-between items-center mb-8">
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Novo Lembrete</h2>
                  <button 
                    onClick={() => setIsBPReminderFormOpen(false)}
                    className="p-2 hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors"
                  >
                    <ChevronRight className="w-6 h-6 rotate-90 text-slate-400 dark:text-slate-500" />
                  </button>
                </div>

                <form onSubmit={addBPReminder} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Horário da Medição</label>
                    <div className="relative">
                      <input 
                        type="time" 
                        required
                        value={bpReminderTime}
                        onChange={(e) => setBPReminderTime(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-white/5 border-none rounded-2xl p-4 text-xl font-bold focus:ring-2 focus:ring-red-500 transition-all text-slate-900 dark:text-white neumorph-inset"
                      />
                      <Clock className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </div>

                  <button 
                    type="submit"
                    className="w-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-4 rounded-2xl font-bold text-lg hover:bg-slate-800 dark:hover:bg-slate-100 transition-all active:scale-[0.98] shadow-xl shadow-slate-200 dark:shadow-none"
                  >
                    Salvar Lembrete
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
