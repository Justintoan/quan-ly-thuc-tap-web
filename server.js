const express = require('express');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const multer = require('multer');

const app = express();
const PORT = 3000;

// 1. Kết nối cơ sở dữ liệu MongoDB
mongoose.connect('mongodb://localhost:27017/internship_db')
    .then(() => console.log('Đã kết nối thành công tới MongoDB: internship_db'))
    .catch((err) => console.error('Lỗi kết nối MongoDB:', err));

// 2. Tạo thư mục uploads nếu chưa tồn tại & cấu hình Multer lưu file CV PDF
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const safeCode = (req.body.studentCode || 'SV').replace(/[^a-zA-Z0-9_-]/g, '');
        cb(null, `CV_${safeCode}_${Date.now()}.pdf`);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // Giới hạn 5MB
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') {
            cb(null, true);
        } else {
            cb(new Error('Chỉ chấp nhận định dạng file PDF (.pdf)!'));
        }
    }
});

// 3. Cấu hình middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadDir)); // Mở đường dẫn tĩnh để xem CV PDF

// ==================== KHAI BÁO CÁC SCHEMA & MODELS ==================== //

// Bảng Users (Tài khoản)
const userSchema = new mongoose.Schema({
    role: { type: String, required: true },
    fullName: { type: String, required: true },
    studentCode: { type: String, default: null },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
}, { timestamps: true });

const User = mongoose.model('User', userSchema, 'users');

// Bảng Jobs (Tin tuyển dụng)
const jobSchema = new mongoose.Schema({
    company: { type: String, required: true },
    title: { type: String, required: true },
    location: { type: String, default: "Toàn quốc" },
    slots: { type: Number, default: 1 },
    description: { type: String, default: "" },
    requirements: { type: String, default: "" }
}, { timestamps: true });

const Job = mongoose.model('Job', jobSchema, 'jobs');

// Bảng Applications (Hồ sơ ứng tuyển - Bổ sung cvUrl)
const applicationSchema = new mongoose.Schema({
    studentName: { type: String, required: true },
    studentCode: { type: String, required: true },
    jobId: { type: String, required: true },
    jobTitle: { type: String, default: "Thực tập sinh" },
    company: { type: String, default: "Doanh nghiệp" },
    cvUrl: { type: String, default: "" },
    status: { type: String, default: "Chờ duyệt" },
    appliedAt: { type: String, default: () => new Date().toLocaleDateString('vi-VN') }
}, { timestamps: true });

const Application = mongoose.model('Application', applicationSchema, 'applications');

// Bảng Reports (Báo cáo thực tập)
const reportSchema = new mongoose.Schema({
    studentCode: { type: String, required: true },
    studentName: { type: String, required: true },
    week: { type: String, required: true },
    link: { type: String, required: true },
    summary: { type: String, default: "" },
    score: { type: String, default: null },
    submittedAt: { type: String, default: () => new Date().toLocaleString('vi-VN') }
}, { timestamps: true });

const Report = mongoose.model('Report', reportSchema, 'reports');

// Tự động tạo 2 tin tuyển dụng mẫu nếu collection 'jobs' còn trống
async function initSampleJobs() {
    try {
        const count = await Job.countDocuments();
        if (count === 0) {
            await Job.insertMany([
                {
                    company: "FPT Software",
                    title: "Thực tập sinh Node.js / Backend",
                    location: "Hồ Chí Minh",
                    slots: 5
                },
                {
                    company: "VNG Corporation",
                    title: "Frontend Developer Intern (ReactJS)",
                    location: "Hà Nội",
                    slots: 3
                }
            ]);
            console.log("Đã khởi tạo các tin tuyển dụng mẫu vào MongoDB!");
        }
    } catch (err) {
        console.error("Lỗi tạo dữ liệu mẫu:", err);
    }
}
initSampleJobs();

// ==================== HỆ THỐNG API MONGODB ==================== //

// --- [A. XÁC THỰC: ĐĂNG KÝ & ĐĂNG NHẬP] ---

app.post('/api/register', async (req, res) => {
    try {
        const { role, fullName, studentCode, email, password } = req.body;

        if (!email || !password || !fullName) {
            return res.status(400).json({ success: false, message: "Vui lòng nhập đầy đủ thông tin!" });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ success: false, message: "Email này đã được sử dụng!" });
        }

        const newUser = new User({
            role: role || 'student',
            fullName,
            studentCode: role === 'student' ? studentCode : null,
            email,
            password
        });

        await newUser.save();
        return res.status(201).json({
            success: true,
            message: "Tài khoản đã được tạo thành công!"
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: "Lỗi máy chủ khi đăng ký!" });
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const { username, password, role } = req.body;

        const matchedUser = await User.findOne({
            email: username,
            password: password,
            role: role
        });

        if (matchedUser) {
            return res.json({
                success: true,
                message: "Đăng nhập thành công!",
                user: {
                    id: matchedUser._id,
                    username: matchedUser.fullName,
                    role: matchedUser.role,
                    studentCode: matchedUser.studentCode
                }
            });
        }

        return res.status(400).json({
            success: false,
            message: "Tài khoản, mật khẩu hoặc vai trò đăng nhập không chính xác!"
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: "Lỗi máy chủ khi đăng nhập!" });
    }
});

// --- [B. QUẢN LÝ TIN TUYỂN DỤNG] ---

app.get('/api/jobs', async (req, res) => {
    try {
        const jobs = await Job.find().sort({ createdAt: -1 });
        res.json({ success: true, data: jobs });
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi khi tải tin tuyển dụng!" });
    }
});

app.post('/api/jobs', async (req, res) => {
    try {
        const { company, title, location, slots, description, requirements } = req.body;
        if (!company || !title) {
            return res.status(400).json({ success: false, message: "Vui lòng điền đủ thông tin bài đăng!" });
        }

        const newJob = new Job({
            company,
            title,
            location: location || "Toàn quốc",
            slots: Number(slots) || 1,
            description: description || "",
            requirements: requirements || ""
        });

        await newJob.save();
        res.status(201).json({ success: true, message: "Đăng tin thành công!", data: newJob });
    } catch (err) {
        console.error("Lỗi khi đăng tin tuyển dụng:", err);
        res.status(500).json({ success: false, message: "Lỗi khi đăng tin tuyển dụng!" });
    }
});

// --- [C. QUẢN LÝ ỨNG TUYỂN & BÁO CÁO (SINH VIÊN)] ---

// Sinh viên nộp hồ sơ ứng tuyển kèm upload CV PDF qua Multer
app.post('/api/apply', (req, res) => {
    upload.single('cvFile')(req, res, async (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message || "Lỗi tải file CV lên máy chủ!" });
        }

        try {
            const { studentName, studentCode, jobId, jobTitle, company } = req.body;
            if (!studentName || !studentCode || !jobId) {
                return res.status(400).json({ success: false, message: "Vui lòng điền đầy đủ thông tin ứng tuyển!" });
            }

            let resolvedJobTitle = jobTitle;
            let resolvedCompany = company;

            if (!resolvedJobTitle || !resolvedCompany) {
                const targetJob = await Job.findById(jobId).catch(() => null);
                if (targetJob) {
                    resolvedJobTitle = targetJob.title;
                    resolvedCompany = targetJob.company;
                }
            }

            const cvUrl = req.file ? `/uploads/${req.file.filename}` : "";

            const application = new Application({
                studentName,
                studentCode,
                jobId,
                jobTitle: resolvedJobTitle || "Thực tập sinh",
                company: resolvedCompany || "Doanh nghiệp",
                cvUrl,
                status: "Chờ duyệt"
            });

            await application.save();
            res.status(201).json({ success: true, message: "Nộp đơn ứng tuyển thành công!", data: application });
        } catch (dbErr) {
            console.error("Lỗi lưu hồ sơ ứng tuyển:", dbErr);
            res.status(500).json({ success: false, message: "Lỗi nộp hồ sơ ứng tuyển!" });
        }
    });
});

app.get('/api/my-applications', async (req, res) => {
    try {
        const { studentCode } = req.query;
        const myApps = await Application.find({ studentCode }).sort({ createdAt: -1 });
        res.json({ success: true, data: myApps });
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi lấy danh sách hồ sơ!" });
    }
});

app.post('/api/reports', async (req, res) => {
    try {
        const { studentCode, studentName, week, link, summary } = req.body;

        const newReport = new Report({
            studentCode,
            studentName,
            week,
            link,
            summary
        });

        await newReport.save();
        res.status(201).json({ success: true, message: "Nộp báo cáo thành công!" });
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi nộp báo cáo thực tập!" });
    }
});

// --- [D. DOANH NGHIỆP DUYỆT ỨNG VIÊN] ---

app.get('/api/company-applications', async (req, res) => {
    try {
        const { company } = req.query;
        const companyApps = await Application.find({
            company: { $regex: new RegExp(`^${company}$`, 'i') }
        }).sort({ createdAt: -1 });

        res.json({ success: true, data: companyApps });
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi lấy danh sách ứng viên!" });
    }
});

app.put('/api/applications/status', async (req, res) => {
    try {
        const { applicationId, status } = req.body;
        const appItem = await Application.findByIdAndUpdate(
            applicationId,
            { status },
            { new: true }
        );

        if (!appItem) {
            return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ!" });
        }

        res.json({ success: true, message: "Cập nhật trạng thái thành công!", data: appItem });
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi cập nhật trạng thái!" });
    }
});

// --- [E. GIẢNG VIÊN / QUẢN TRỊ] ---

app.get('/api/reports/all', async (req, res) => {
    try {
        const allReports = await Report.find().sort({ createdAt: -1 });
        res.json({ success: true, data: allReports });
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi lấy danh sách báo cáo!" });
    }
});

app.put('/api/reports/grade', async (req, res) => {
    try {
        const { reportId, score } = req.body;
        const reportItem = await Report.findByIdAndUpdate(
            reportId,
            { score },
            { new: true }
        );

        if (!reportItem) {
            return res.status(404).json({ success: false, message: "Không tìm thấy bài báo cáo!" });
        }

        res.json({ success: true, message: "Chấm điểm thành công!", data: reportItem });
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi chấm điểm báo cáo!" });
    }
});

// ====================================================== //
// KHỞI ĐỘNG SERVER
// ====================================================== //
app.listen(PORT, () => {
    console.log(`==================================================`);
    console.log(`Server đang chạy tại: http://localhost:${PORT}`);
    console.log(`Nhấn Ctrl + C trong Terminal để dừng server.`);
    console.log(`==================================================`);
});