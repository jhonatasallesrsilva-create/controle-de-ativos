# AssetTI · Controle de Ativos de TI

> Sistema web completo para gerenciamento de ativos de TI, desenvolvido com HTML/CSS/JavaScript puro no frontend e Google Apps Script + Google Sheets como backend — sem custo de infraestrutura.

![Version](https://img.shields.io/badge/versão-6.0-blue)
![Stack](https://img.shields.io/badge/stack-HTML%20%7C%20GAS%20%7C%20Google%20Sheets-informational)
![License](https://img.shields.io/badge/licença-MIT-green)

---

## 📋 Sobre o projeto

O **AssetTI** nasceu da necessidade real de rastrear centenas de equipamentos de TI dentro de uma organização — impressoras, notebooks, celulares, desktops e outros dispositivos — de forma centralizada, acessível e sem dependência de softwares caros.

A solução usa o **Google Sheets como banco de dados**, o **Google Apps Script como API REST** e um **frontend 100% offline-capable** em HTML/JS, resultando em um sistema funcional, seguro e de custo zero para hospedagem.

---

## ✨ Funcionalidades

### Dashboard
- Visão geral dos ativos: total, ativos, em uso, em manutenção, inativos, locados e próprios
- Gráficos interativos por categoria, status, posse e departamento (Chart.js)
- Alertas automáticos para ativos sem usuário

### Gestão de ativos
- **6 categorias**: Impressoras A4, Impressoras Térmicas, Celulares, Notebooks, Desktops, Terminais de Produção 
- Cadastro completo com campos específicos por tipo de equipamento
- Campos: ID, marca, modelo, número de série, IP, hostname, departamento, usuário, status, posse (locado/próprio), localização, foto e observações
- Filtros dinâmicos por status, posse e texto livre
- Scanner de código de barras via câmera do dispositivo

### Histórico e rastreabilidade
- Log completo de manutenções e chamados por ativo
- Histórico de troca de usuário com data, de quem saiu e para quem foi
- Registros de manutenção preventiva com fotos (antes e depois)
- Upload de anexos (imagens/PDF) direto para o Google Drive

### Importação / Exportação
- Exportação para Excel (.xlsx) com dados filtrados
- Geração de relatório PDF
- Importação via planilha exportada pelo próprio sistema

### Gerenciamento de usuários
- Sistema de login com autenticação server-side
- 3 níveis de acesso: **consulta**, **editor** e **admin**
- Senhas com hash SHA-256 + salt (formato v2s)

### Interface
- Modo escuro / claro
- Design responsivo
- Busca global em todos os ativos
- Hover-card com resumo rápido de cada ativo

---

## 🔐 Segurança (v6)

| Recurso | Descrição |
|---|---|
| **Autenticação server-side** | Sessões gerenciadas pelo CacheService do Apps Script (expiram em 8h) |
| **Controle de acesso por role** | Cada ação da API verifica a permissão do usuário (consulta / editor / admin) |
| **Rate limiting** | Máximo de 60 requisições por minuto por token |
| **Log de segurança** | Ações críticas registradas em aba dedicada (Log_Seguranca) |
| **Validação de upload** | Tipo e tamanho verificados no servidor (máx. 10MB, tipos permitidos: jpg, png, webp, gif, pdf, doc, docx) |
| **Hash de senha com salt** | Formato `v2s:SALT:HASH` — o servidor recomputa o hash para comparar |

---

## 🛠️ Tecnologias

| Camada | Tecnologia |
|---|---|
| Frontend | HTML5, CSS3, JavaScript (ES6+) |
| Gráficos | Chart.js 4.4.0 (embutido no HTML) |
| Scanner | API nativa do navegador (MediaDevices / BarcodeDetector) |
| Backend | Google Apps Script (Web App) |
| Banco de dados | Google Sheets (abas separadas por categoria) |
| Armazenamento de arquivos | Google Drive |
| Autenticação | CacheService (sessões) + SHA-256 com salt |

---

## 📁 Estrutura do Google Sheets

O backend usa as seguintes abas na planilha:

| Aba | Conteúdo |
|---|---|
| `Impressoras_A4` | Ativos de impressoras A4 |
| `Impressoras_Termicas` | Ativos de impressoras térmicas |
| `Celulares` | Ativos de celulares |
| `Notebooks` | Ativos de notebooks |
| `Desktops` | Ativos de desktops |
| `PPI_SIP` | Ativos de terminais PPI/SIP |
| `Usuarios` | Usuários e credenciais (hash) |
| `Historico` | Log de manutenções e chamados |
| `Hist_Usuarios` | Histórico de troca de usuário por ativo |
| `Preventivas` | Registros de manutenção preventiva |
| `Log_Seguranca` | Log de eventos de segurança |
| `Config` | Metadados (ex: data da última modificação) |

---

## 🚀 Como configurar

### Pré-requisitos
- Conta Google (Google Sheets + Google Drive)
- Acesso ao Google Apps Script

### Passo a passo

**1. Configurar o backend (Apps Script)**

1. Crie uma nova planilha no Google Sheets
2. Acesse **Extensões → Apps Script**
3. Cole o conteúdo do arquivo `apps_script.js`
4. Defina um valor secreto para `API_TOKEN` — use qualquer UUID gerado por você
5. Execute a função `configurarPlanilha()` uma única vez — ela cria todas as abas com os cabeçalhos corretos
6. Implante como **Web App**:
   - Executar como: *Eu*
   - Quem tem acesso: *Qualquer pessoa*
7. Copie a URL gerada

**2. Configurar o frontend (HTML)**

1. Abra o arquivo `index.html`
2. Localize a constante `API_URL` e substitua pela URL do Web App copiada no passo anterior
3. Defina o mesmo valor de `API_TOKEN` que você usou no Apps Script
4. Salve e abra o arquivo no navegador

**3. Criar o primeiro usuário admin**

Na aba `Usuarios` da planilha, adicione manualmente:

| user | pwd | role |
|---|---|---|
| `admin` | `[hash SHA-256 da senha]` | `admin` |

> Dica: use `configurarPlanilha()` para garantir que todos os cabeçalhos estão corretos antes de popular os dados.

---

## 📸 Capturas de tela

> *Adicione capturas de tela do sistema aqui*

| Dashboard | Lista de ativos |
|---|---|
| ![Dashboard](screenshots/dashboard.png) | ![Lista](screenshots/lista.png) |

---

## 🤝 Contribuindo

Contribuições são bem-vindas! Sinta-se à vontade para abrir issues ou pull requests.

1. Faça um fork do projeto
2. Crie uma branch: `git checkout -b feature/minha-feature`
3. Commit suas mudanças: `git commit -m 'feat: minha feature'`
4. Push para a branch: `git push origin feature/minha-feature`
5. Abra um Pull Request

---

## 📄 Licença

Distribuído sob a licença MIT. Veja `LICENSE` para mais informações.

---

## 👤 Autor

**Jhonata Sales**  
[LinkedIn](https://www.linkedin.com/in/jhonatasallesti) · [GitHub](https://github.com/jhonatasallesrsilva-create)
