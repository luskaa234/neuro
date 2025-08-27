"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { 
  Calendar, 
  Plus, 
  Trash2, 
  Copy, 
  Download, 
  Upload, 
  Undo, 
  Redo,
  AlertTriangle,
  FileSpreadsheet
} from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { toast } from 'sonner';

interface ScheduleRow {
  id: string;
  patient_name: string;
  date: string;
  time: string;
  doctor: string;
  status: 'agendado' | 'confirmado' | 'realizado' | 'cancelado';
  price: number;
  notes?: string;
  created_at: string;
}

interface HistoryAction {
  type: 'add' | 'edit' | 'delete';
  data: ScheduleRow[];
  timestamp: number;
}

export function ExcelScheduleGrid() {
  const { appointments, doctors, patients, deleteAppointment } = useApp();
  const [scheduleData, setScheduleData] = useState<ScheduleRow[]>([]);
  const [editingCell, setEditingCell] = useState<{ rowId: string; field: string } | null>(null);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState({ start: '', end: '' });
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [history, setHistory] = useState<HistoryAction[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  
  const tableRef = useRef<HTMLTableElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Carregar dados do Supabase e converter para formato Excel
  useEffect(() => {
    loadScheduleData();
  }, [appointments, patients, doctors]);

  // Atalhos de teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case 'Enter':
            e.preventDefault();
            addNewRow();
            break;
          case 'z':
            e.preventDefault();
            undo();
            break;
          case 'y':
            e.preventDefault();
            redo();
            break;
          case 's':
            e.preventDefault();
            exportToExcel();
            break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const loadScheduleData = () => {
    try {
      const convertedData: ScheduleRow[] = appointments.map(apt => {
        const patient = patients.find(p => p.id === apt.patient_id);
        const doctor = doctors.find(d => d.id === apt.doctor_id);
        
        return {
          id: apt.id,
          patient_name: patient?.name || 'Paciente não encontrado',
          date: apt.date,
          time: apt.time,
          doctor: doctor?.name || 'Médico não encontrado',
          status: apt.status,
          price: apt.price,
          notes: apt.notes,
          created_at: apt.created_at
        };
      });

      setScheduleData(convertedData.sort((a, b) => {
        const dateCompare = new Date(a.date).getTime() - new Date(b.date).getTime();
        if (dateCompare === 0) {
          return a.time.localeCompare(b.time);
        }
        return dateCompare;
      }));

      detectConflicts(convertedData);
    } catch (error) {
      console.error('Erro ao carregar dados:', error);
    }
  };

  const detectConflicts = (data: ScheduleRow[]) => {
    const conflictIds: string[] = [];
    const seen = new Map<string, string>();

    data.forEach(row => {
      if (row.status === 'cancelado') return;
      
      const key = `${row.doctor}-${row.date}-${row.time}`;
      if (seen.has(key)) {
        conflictIds.push(row.id);
        conflictIds.push(seen.get(key)!);
      } else {
        seen.set(key, row.id);
      }
    });

    setConflicts([...new Set(conflictIds)]);
  };

  const addToHistory = (action: HistoryAction) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(action);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  const undo = () => {
    if (historyIndex > 0) {
      const previousState = history[historyIndex - 1];
      setScheduleData(previousState.data);
      setHistoryIndex(historyIndex - 1);
      toast.success('↶ Ação desfeita');
    }
  };

  const redo = () => {
    if (historyIndex < history.length - 1) {
      const nextState = history[historyIndex + 1];
      setScheduleData(nextState.data);
      setHistoryIndex(historyIndex + 1);
      toast.success('↷ Ação refeita');
    }
  };

  const addNewRow = () => {
    const newRow: ScheduleRow = {
      id: `temp-${Date.now()}`,
      patient_name: '',
      date: new Date().toISOString().split('T')[0],
      time: '09:00',
      doctor: '',
      status: 'agendado',
      price: 300,
      created_at: new Date().toISOString()
    };

    const newData = [...scheduleData, newRow];
    addToHistory({ type: 'add', data: scheduleData, timestamp: Date.now() });
    setScheduleData(newData);
    
    // Focar na primeira célula da nova linha
    setTimeout(() => {
      setEditingCell({ rowId: newRow.id, field: 'patient_name' });
    }, 100);
  };

  const duplicateRow = (rowId: string) => {
    const originalRow = scheduleData.find(row => row.id === rowId);
    if (!originalRow) return;

    const duplicatedRow: ScheduleRow = {
      ...originalRow,
      id: `temp-${Date.now()}`,
      created_at: new Date().toISOString()
    };

    const newData = [...scheduleData, duplicatedRow];
    addToHistory({ type: 'add', data: scheduleData, timestamp: Date.now() });
    setScheduleData(newData);
    toast.success('✅ Linha duplicada');
  };

  const deleteRow = async (rowId: string) => {
    const row = scheduleData.find(r => r.id === rowId);
    if (!row) return;

    const confirmMessage = `Tem certeza que deseja EXCLUIR PERMANENTEMENTE esta consulta?

📋 Detalhes:
• Paciente: ${row.patient_name}
• Data: ${new Date(row.date).toLocaleDateString('pt-BR')}
• Hora: ${row.time}
• Médico: ${row.doctor}
• Valor: R$ ${row.price.toLocaleString('pt-BR')}

🗑️ SERÁ REMOVIDO PERMANENTEMENTE DO BANCO DE DADOS!
⚠️ ESTA AÇÃO NÃO PODE SER DESFEITA!`;

    if (window.confirm(confirmMessage)) {
      try {
        addToHistory({ type: 'delete', data: scheduleData, timestamp: Date.now() });
        
        // Se não for linha temporária, excluir do Supabase
        if (!rowId.startsWith('temp-')) {
          console.log('🗑️ EXCLUINDO CONSULTA PERMANENTEMENTE DO SUPABASE:', rowId);
          
          const success = await deleteAppointment(rowId);
          
          if (success) {
            // Remover da lista local
            const newData = scheduleData.filter(row => row.id !== rowId);
            setScheduleData(newData);
            toast.success('🗑️ Consulta EXCLUÍDA PERMANENTEMENTE do banco de dados!');
          } else {
            toast.error('❌ Erro ao excluir consulta do banco');
          }
        } else {
          // Linha temporária - apenas remover da lista
          const newData = scheduleData.filter(row => row.id !== rowId);
          setScheduleData(newData);
          toast.success('✅ Linha temporária excluída');
        }
      } catch (error) {
        console.error('❌ Erro ao excluir linha:', error);
        toast.error('❌ Erro ao excluir linha');
      }
    }
  };

  const updateCell = (rowId: string, field: string, value: string | number) => {
    const newData = scheduleData.map(row => {
      if (row.id === rowId) {
        const updatedRow = { ...row, [field]: value };
        
        // Validar conflitos
        if (field === 'doctor' || field === 'date' || field === 'time') {
          const conflictKey = `${updatedRow.doctor}-${updatedRow.date}-${updatedRow.time}`;
          const hasConflict = scheduleData.some(r => 
            r.id !== rowId && 
            r.status !== 'cancelado' &&
            `${r.doctor}-${r.date}-${r.time}` === conflictKey
          );
          
          if (hasConflict) {
            toast.error('❌ CONFLITO! Mesmo médico, data e horário já existem');
            return row; // Não atualizar se houver conflito
          }
        }
        
        return updatedRow;
      }
      return row;
    });

    addToHistory({ type: 'edit', data: scheduleData, timestamp: Date.now() });
    setScheduleData(newData);
    detectConflicts(newData);
  };

  const handleCellEdit = (rowId: string, field: string, value: string) => {
    let processedValue: string | number = value;
    
    // Validações específicas por campo
    switch (field) {
      case 'date':
        if (!value.match(/^\d{4}-\d{2}-\d{2}$/)) {
          toast.error('❌ Formato de data inválido');
          return;
        }
        break;
      case 'time':
        if (!value.match(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/)) {
          toast.error('❌ Formato de hora inválido (00:00-23:59)');
          return;
        }
        break;
      case 'price':
        processedValue = parseFloat(value) || 0;
        if (processedValue <= 0) {
          toast.error('❌ Preço deve ser maior que zero');
          return;
        }
        break;
    }

    updateCell(rowId, field, processedValue);
    setEditingCell(null);
  };

  const getFilteredData = () => {
    let filtered = scheduleData;

    // Filtro por nome
    if (searchTerm) {
      filtered = filtered.filter(row => 
        row.patient_name.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Filtro por data
    if (dateFilter.start) {
      filtered = filtered.filter(row => row.date >= dateFilter.start);
    }
    if (dateFilter.end) {
      filtered = filtered.filter(row => row.date <= dateFilter.end);
    }

    // Filtro por médico
    if (doctorFilter && doctorFilter !== 'all') {
      filtered = filtered.filter(row => row.doctor === doctorFilter);
    }

    return filtered.sort((a, b) => {
      const dateCompare = new Date(a.date).getTime() - new Date(b.date).getTime();
      if (dateCompare === 0) {
        return a.time.localeCompare(b.time);
      }
      return dateCompare;
    });
  };

  const exportToCSV = () => {
    try {
      setIsExporting(true);
      
      const headers = ['Nome do Paciente', 'Data', 'Hora', 'Médico'];
      const csvContent = [
        headers.join(','),
        ...getFilteredData().map(row => [
          `"${row.patient_name}"`,
          new Date(row.date).toLocaleDateString('pt-BR'),
          row.time,
          `"${row.doctor}"`
        ].join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `agendamentos-${new Date().toISOString().split('T')[0]}.csv`;
      link.click();
      
      toast.success('✅ CSV exportado com sucesso!');
    } catch (error) {
      toast.error('❌ Erro ao exportar CSV');
    } finally {
      setIsExporting(false);
    }
  };

  const exportToExcel = () => {
    try {
      setIsExporting(true);
      
      const data = getFilteredData().map(row => ({
        'Nome do Paciente': row.patient_name,
        'Data': new Date(row.date).toLocaleDateString('pt-BR'),
        'Hora': row.time,
        'Médico': row.doctor
      }));

      console.log('📊 Dados para Excel:', data);
      toast.success('✅ Dados preparados para Excel');
    } catch (error) {
      toast.error('❌ Erro ao exportar Excel');
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const lines = text.split('\n');
        const headers = lines[0].split(',');
        
        // Validar colunas esperadas
        const expectedHeaders = ['Nome do Paciente', 'Data', 'Hora', 'Médico'];
        const hasValidHeaders = expectedHeaders.every(header => 
          headers.some(h => h.trim().includes(header))
        );

        if (!hasValidHeaders) {
          toast.error('❌ Arquivo deve conter as colunas: Nome do Paciente, Data, Hora, Médico');
          return;
        }

        // Processar linhas
        const importedData: ScheduleRow[] = [];
        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(',');
          if (values.length >= 4) {
            importedData.push({
              id: `imported-${Date.now()}-${i}`,
              patient_name: values[0].replace(/"/g, '').trim(),
              date: values[1].trim(),
              time: values[2].trim(),
              doctor: values[3].replace(/"/g, '').trim(),
              status: 'agendado',
              price: 300,
              created_at: new Date().toISOString()
            });
          }
        }

        addToHistory({ type: 'add', data: scheduleData, timestamp: Date.now() });
        setScheduleData([...scheduleData, ...importedData]);
        toast.success(`✅ ${importedData.length} linhas importadas!`);
      } catch (error) {
        toast.error('❌ Erro ao importar arquivo');
      }
    };
    
    reader.readAsText(file);
    event.target.value = '';
  };

  const generateTimeOptions = () => {
    const times = [];
    for (let hour = 8; hour <= 21; hour++) {
      for (let minute = 0; minute < 60; minute += 15) {
        const timeString = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
        times.push(timeString);
      }
    }
    return times;
  };

  const timeOptions = generateTimeOptions();
  const filteredData = getFilteredData();

  const renderEditableCell = (row: ScheduleRow, field: string, value: string | number) => {
    const isEditing = editingCell?.rowId === row.id && editingCell?.field === field;
    const hasConflict = conflicts.includes(row.id);

    if (isEditing) {
      switch (field) {
        case 'date':
          return (
            <Input
              type="date"
              defaultValue={value as string}
              autoFocus
              onBlur={(e) => handleCellEdit(row.id, field, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleCellEdit(row.id, field, e.currentTarget.value);
                } else if (e.key === 'Escape') {
                  setEditingCell(null);
                }
              }}
              className="h-8 text-sm"
            />
          );
        case 'time':
          return (
            <Select
              defaultValue={value as string}
              onValueChange={(newValue) => handleCellEdit(row.id, field, newValue)}
            >
              <SelectTrigger className="h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {timeOptions.map(time => (
                  <SelectItem key={time} value={time}>
                    {time}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        case 'doctor':
          return (
            <Select
              defaultValue={value as string}
              onValueChange={(newValue) => handleCellEdit(row.id, field, newValue)}
            >
              <SelectTrigger className="h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {doctors.map(doctor => (
                  <SelectItem key={doctor.id} value={doctor.name}>
                    {doctor.name} - {doctor.specialty}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        default:
          return (
            <Input
              defaultValue={value as string}
              autoFocus
              onBlur={(e) => handleCellEdit(row.id, field, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleCellEdit(row.id, field, e.currentTarget.value);
                } else if (e.key === 'Escape') {
                  setEditingCell(null);
                } else if (e.key === 'Tab') {
                  e.preventDefault();
                  // Navegar para próxima célula
                  const fields = ['patient_name', 'date', 'time', 'doctor'];
                  const currentIndex = fields.indexOf(field);
                  const nextField = fields[currentIndex + 1];
                  if (nextField) {
                    handleCellEdit(row.id, field, e.currentTarget.value);
                    setTimeout(() => {
                      setEditingCell({ rowId: row.id, field: nextField });
                    }, 50);
                  }
                }
              }}
              className="h-8 text-sm"
            />
          );
      }
    }

    return (
      <div
        className={`p-2 cursor-pointer hover:bg-gray-50 transition-colors ${
          hasConflict ? 'bg-red-100 border-2 border-red-300' : ''
        }`}
        onDoubleClick={() => setEditingCell({ rowId: row.id, field })}
        title={hasConflict ? '⚠️ CONFLITO: Mesmo médico, data e horário' : ''}
      >
        {field === 'date' ? new Date(value as string).toLocaleDateString('pt-BR') : value}
        {hasConflict && field === 'doctor' && (
          <AlertTriangle className="inline h-4 w-4 text-red-500 ml-1" />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">📊 Agendamento Excel com EXCLUSÃO REAL</h1>
          <p className="text-gray-600 mt-2">
            <strong>🗑️ Botão vermelho = EXCLUSÃO PERMANENTE do banco</strong> | Duplo clique para editar
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Badge variant={autoSaveStatus === 'saved' ? 'default' : autoSaveStatus === 'saving' ? 'secondary' : 'destructive'}>
            {autoSaveStatus === 'saved' ? '✅ Salvo' : autoSaveStatus === 'saving' ? '💾 Salvando...' : '❌ Erro'}
          </Badge>
          
          <Button variant="outline" size="sm" onClick={undo} disabled={historyIndex <= 0}>
            <Undo className="h-4 w-4" />
          </Button>
          
          <Button variant="outline" size="sm" onClick={redo} disabled={historyIndex >= history.length - 1}>
            <Redo className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Barra de ferramentas */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <FileSpreadsheet className="mr-2 h-5 w-5" />
            Ferramentas Excel
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Ações */}
            <div className="space-y-2">
              <Label className="font-bold">🔧 Ações</Label>
              <div className="flex space-x-2">
                <Button size="sm" onClick={addNewRow}>
                  <Plus className="h-4 w-4 mr-1" />
                  Nova Linha
                
                </Button>
                <Button size="sm" variant="outline" onClick={() => {
                  if (selectedRows.length > 0) {
                    duplicateRow(selectedRows[0]);
                  } else {
                    toast.error('Selecione uma linha para duplicar');
                  }
                }}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Busca */}
            <div className="space-y-2">
              <Label className="font-bold">🔍 Buscar Paciente</Label>
              <Input
                placeholder="Nome do paciente..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-8"
              />
            </div>

            {/* Filtros */}
            <div className="space-y-2">
              <Label className="font-bold">📅 Filtro por Data</Label>
              <div className="flex space-x-1">
                <Input
                  type="date"
                  value={dateFilter.start}
                  onChange={(e) => setDateFilter(prev => ({ ...prev, start: e.target.value }))}
                  className="h-8 text-xs"
                />
                <Input
                  type="date"
                  value={dateFilter.end}
                  onChange={(e) => setDateFilter(prev => ({ ...prev, end: e.target.value }))}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Exportar/Importar */}
            <div className="space-y-2">
              <Label className="font-bold">📤 Exportar/Importar</Label>
              <div className="flex space-x-2">
                <Button size="sm" variant="outline" onClick={exportToCSV} disabled={isExporting}>
                  <Download className="h-4 w-4 mr-1" />
                  CSV
                </Button>
                <Button size="sm" variant="outline" onClick={exportToExcel} disabled={isExporting}>
                  <FileSpreadsheet className="h-4 w-4 mr-1" />
                  Excel
                </Button>
                <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="h-4 w-4" />
                </Button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx"
                onChange={handleFileImport}
                className="hidden"
              />
            </div>
          </div>

          {/* Filtro por médico */}
          <div className="mt-4">
            <Label className="font-bold">👨‍⚕️ Filtro por Médico</Label>
            <Select value={doctorFilter} onValueChange={setDoctorFilter}>
              <SelectTrigger className="w-full mt-2">
                <SelectValue placeholder="Todos os médicos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os médicos</SelectItem>
                {doctors.map(doctor => (
                  <SelectItem key={doctor.id} value={doctor.name}>
                    {doctor.name} - {doctor.specialty}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Grid estilo Excel */}
      <Card className="shadow-xl">
        <CardHeader className="bg-gradient-to-r from-blue-100 to-purple-100">
          <CardTitle className="flex items-center justify-between">
            <span>📋 Agenda Excel ({filteredData.length} agendamentos)</span>
            <div className="flex items-center space-x-2">
              {conflicts.length > 0 && (
                <Badge variant="destructive">
                  ⚠️ {conflicts.length} conflito{conflicts.length !== 1 ? 's' : ''}
                </Badge>
              )}
              <Badge variant="outline">
                🗑️ Botão vermelho = EXCLUSÃO PERMANENTE
              </Badge>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-auto max-h-[600px]">
            <Table ref={tableRef}>
              <TableHeader className="sticky top-0 bg-white z-10">
                <TableRow className="bg-gradient-to-r from-gray-100 to-gray-200">
                  <TableHead className="w-8 text-center">#</TableHead>
                  <TableHead className="min-w-[200px]">👤 Nome do Paciente</TableHead>
                  <TableHead className="min-w-[120px]">📅 Data</TableHead>
                  <TableHead className="min-w-[100px]">⏰ Hora</TableHead>
                  <TableHead className="min-w-[180px]">👨‍⚕️ Médico</TableHead>
                  <TableHead className="min-w-[100px]">📊 Status</TableHead>
                  <TableHead className="min-w-[100px]">💰 Valor</TableHead>
                  <TableHead className="w-24">🗑️ Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredData.map((row, index) => {
                  const hasConflict = conflicts.includes(row.id);
                  const isSelected = selectedRows.includes(row.id);
                  
                  return (
                    <TableRow 
                      key={row.id}
                      className={`
                        ${index % 2 === 0 ? 'bg-gray-25' : 'bg-white'}
                        ${hasConflict ? 'bg-red-50 border-l-4 border-l-red-500' : ''}
                        ${isSelected ? '!bg-blue-100' : ''}
                        hover:bg-blue-50 transition-colors
                      `}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedRows(selectedRows.filter(id => id !== row.id));
                        } else {
                          setSelectedRows([...selectedRows, row.id]);
                        }
                      }}
                    >
                      <TableCell className="text-center text-xs text-gray-500 font-mono">
                        {index + 1}
                      </TableCell>
                      
                      <TableCell className="font-medium">
                        {renderEditableCell(row, 'patient_name', row.patient_name)}
                      </TableCell>
                      
                      <TableCell>
                        {renderEditableCell(row, 'date', row.date)}
                      </TableCell>
                      
                      <TableCell>
                        {renderEditableCell(row, 'time', row.time)}
                      </TableCell>
                      
                      <TableCell>
                        {renderEditableCell(row, 'doctor', row.doctor)}
                      </TableCell>
                      
                      <TableCell>
                        <Badge variant={
                          row.status === 'confirmado' ? 'default' :
                          row.status === 'agendado' ? 'secondary' :
                          row.status === 'realizado' ? 'outline' : 'destructive'
                        }>
                          {row.status}
                        </Badge>
                      </TableCell>
                      
                      <TableCell className="text-green-600 font-medium">
                        R$ {row.price.toLocaleString('pt-BR')}
                      </TableCell>
                      
                      <TableCell>
                        <div className="flex space-x-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicateRow(row.id);
                            }}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteRow(row.id);
                            }}
                            className="bg-red-600 hover:bg-red-700"
                            title="🗑️ EXCLUSÃO PERMANENTE do banco de dados"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Alerta de exclusão permanente */}
      <Card className="border-red-200 bg-red-50">
        <CardHeader>
          <CardTitle className="text-red-800">🗑️ Aviso sobre Exclusões</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-red-700 space-y-2">
            <p><strong>⚠️ ATENÇÃO:</strong> Todos os botões vermelhos fazem <strong>EXCLUSÃO PERMANENTE</strong> do banco de dados Supabase.</p>
            <p><strong>🔄 TESTE:</strong> Exclua um agendamento, recarregue a página (F5) - ele não voltará!</p>
            <p><strong>❌ NÃO HÁ RECUPERAÇÃO</strong> após confirmar a exclusão.</p>
          </div>
        </CardContent>
      </Card>

      {/* Estatísticas */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">📊 Total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{filteredData.length}</div>
            <p className="text-xs text-gray-500">Agendamentos</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">⚠️ Conflitos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{conflicts.length}</div>
            <p className="text-xs text-gray-500">Horários duplicados</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">📅 Hoje</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {filteredData.filter(row => row.date === new Date().toISOString().split('T')[0]).length}
            </div>
            <p className="text-xs text-gray-500">Consultas hoje</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">⏳ Pendentes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">
              {filteredData.filter(row => row.status === 'agendado').length}
            </div>
            <p className="text-xs text-gray-500">Não confirmadas</p>
          </CardContent>
        </Card>
      </div>

      {/* Atalhos de teclado */}
      <Card>
        <CardHeader>
          <CardTitle>⌨️ Atalhos de Teclado</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">Ctrl+Enter</kbd> Nova linha</div>
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">Tab</kbd> Próxima célula</div>
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">Ctrl+Z</kbd> Desfazer</div>
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">Ctrl+Y</kbd> Refazer</div>
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">Enter</kbd> Confirmar edição</div>
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">Esc</kbd> Cancelar edição</div>
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">Duplo clique</kbd> Editar célula</div>
            <div><kbd className="bg-gray-100 px-2 py-1 rounded">🗑️ Botão vermelho</kbd> EXCLUSÃO PERMANENTE</div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}