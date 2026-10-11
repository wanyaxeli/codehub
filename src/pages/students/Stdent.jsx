import React,{useState,useEffect} from 'react'
import pic from '../../assets/hubImage.png'
import { useLocation,useNavigate } from 'react-router-dom'
import axios from 'axios'
import ScheduleClasses from './ScheduleClasses'
import Portal from '@/Components/Portal'
export default function Stdent() {
  const initialState={grade:'',teacher:'',module:""}
  const initialEditState={name:'',email:'',password:'',phone_number:""}
  const FeesinitialState={amount:'',amountPerClass:''}
  const promteInstialState={promoteclass:'',promotemodule:'',promoteclassType:'',lessonNumber:''}
  const initialStateforLessonAttendace={first_day:'',second_day:'',
  first_time:'',second_time:''}
  const [fees,setFees]=useState(FeesinitialState)
  const [editDatails,setEditDatails]=useState(initialEditState)
  const [promoteValues,setPromoteValues]=useState(promteInstialState)
  const [studentId,setStudentId]=useState('')
  const [student,setStudent]=useState('')
  const [openPortal,setPortal]=useState(false)
  const [token,setToken]=useState(null)
  const [lessonNumber,setLessonNumber]=useState('')
  const daysOfWeek = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday","Saturday","Sunday"];
  const [selectedTimes, setSelectedTimes] = useState({});
  const location = useLocation()
  const navigate = useNavigate()
  const [classManagement,SetClassManagement]=useState(initialState)
  const [classLesson,SetClassLesson]=useState(initialStateforLessonAttendace)
  const handleFees =(e)=>{
    const {name,value}=e.target
  setFees({ ...fees, [name]: value })
  }
  const handleClassManagementInput =(e)=>{
   const {name,value}=e.target
   if (name === 'teacher') {
    SetClassManagement({ ...classManagement, [name]: value.toUpperCase() });
  } else {
    SetClassManagement({ ...classManagement, [name]: value });
  }
  }
  const handleTimeChange = (day, time) => {
    setSelectedTimes(prev => ({ ...prev, [day]: time }));
  };
  const handleActivate =()=>{
   if (studentId && fees.amount && fees.amountPerClass){
      const id = studentId
      const url=`https://api.codingscholar.com/updateFee/${id}`
      const data={studentId:studentId,fees:fees.amount,feesPerClass:fees.amountPerClass}
      axios.put(url,data,{headers:{
        'Content-Type':'application/json'
      }})
      .then(res=>{
        console.log(res.data)
        setFees('')
        alert("Student class activated successfully!")
      })
      .catch(error=>console.log(error))
   }else{
    alert ("Inputs empty")
   }
  }
  const handleToMath=()=>{
    if(studentId){
      navigate("/teacher/dashboard/Special Class",{state:studentId})
    }else{
      alert('Error No Student Found')
    }
  }
  const handleToClassGroup=()=>{
    if(studentId){
      navigate('/teacher/dashboard/Special Groups',{state:studentId})
    }else{
      alert('Error No Student Found')
    }
  }
  const handleAddStudentToClass =()=>{
   if(studentId && classManagement.grade && classManagement.module && classManagement.teacher){
    console.log('hello class',studentId,classManagement.teacher)
    const id = studentId
    const url=`https://api.codingscholar.com/createStudentRoom/${id}`
    const splitname = classManagement.teacher.trim().split(/\s+/);
    const first_name=splitname[0]
    const last_name=splitname[1]
    const data={...classManagement,...{first_name:first_name,roomType:'coding',last_name:last_name}}
    axios.post(url,data)
    .then(res=>{
      SetClassManagement(initialState)
      alert(res.data)
    })
    .catch(error=>console.log(error))
   }
  }
  const handleLessonAttendance =(e)=>{
   const {name,value}=e.target
   SetClassLesson({...classLesson,[name]:value})
  }
  console.log('assrr',editDatails)
  function GetStudent(){
    if(studentId){
      const id = studentId
    const url=`https://api.codingscholar.com/specificStudent/${id}`
    axios.get(url)
    .then(res=>{
      console.log(res.data)
      const {student} = res.data
      setStudent(student)
    })
    }
  }
  const handleSubmitLessonAttendance =()=>{
  if(studentId && lessonNumber){
    const id = studentId
     // Convert local date & time to UTC
    // const localDateTime = new Date(`${values.date}T${values.time}`);
    // const utcDateTime = localDateTime.toISOString();
    const url=`https://api.codingscholar.com/StudentLesson/${id}`
    const data = {
      lesson_schedule: selectedTimes,
      roomType: 'coding',
      lessonNumber:parseInt(lessonNumber)
    };
    axios.post(url,data)
    .then(res=>{
      console.log(res.data)
      SetClassLesson(initialStateforLessonAttendace)
      alert('Class attendance time picked successfully ')
      setSelectedTimes({})
      setLessonNumber('')
    })
    .catch(error=>console.log(error))  
  }

  }
   useEffect(()=>{  
   const {state}=location
   setStudentId(state)
   },[ ])
   useEffect(()=>{
    GetStudent()
   },[studentId])
   async function getToken(){
    try{
        const token= localStorage.getItem('token') // No need to await
        if (token){
            setToken(token);
        }
    } catch(error) {
        console.log(error);
}
}
   const handlePromoteValue=(e)=>{
     const {name,value}=e.target
     setPromoteValues({...promoteValues,[name]:value})
   }
  const handlePromote=()=>{
   if(studentId && promoteValues.promoteclass && promoteValues.promotemodule && promoteValues.promoteclassType){
    const id=studentId
    const url=`https://api.codingscholar.com/promotion/${id}`
    const data={className:promoteValues.promoteclass,lessonNumber:parseInt(promoteValues.lessonNumber),roomType:promoteValues.promoteclassType,module:promoteValues.promotemodule}
    axios.post(url,data)
    .then(res=>{
      console.log(res.data)
      const {student} = res.data
      alert('Student promoted successfully')
      setStudent(student)
      setPromoteValues(promteInstialState)
    })
   }
  }
   const handleTocert=()=>{
    console.log('stude',student.user)
    navigate('/student/dashboard/certificate',{state:student.user})
   }
   const handleToAllClasses=()=>{
    navigate('/teacher/dashboard/Student lessons',{state:student.user})
   }
   function convertToUTC(dayOfWeek, timeString) {
    const daysMap = {
      Sunday: 0,
      Monday: 1,
      Tuesday: 2,
      Wednesday: 3,
      Thursday: 4,
      Friday: 5,
      Saturday: 6,
    };
  
    const now = new Date();
    const currentDay = now.getDay();
    const targetDay = daysMap[dayOfWeek];
  
    // Calculate how many days ahead the target day is
    const dayDiff = (targetDay + 7 - currentDay) % 7;
    now.setDate(now.getDate() + dayDiff);
  
    // Parse time string like "08:20 PM"
    const [time, meridiem] = timeString.split(' ');
    let [hours, minutes] = time.split(':').map(Number);
  
    if (meridiem === 'PM' && hours !== 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
  
    // Set time
    now.setHours(hours, minutes, 0, 0);
  
    // Return UTC version
    return now.toISOString(); // Or use now.toUTCString() if you prefer
  }
  const handleToScheduleClasses =()=>{
    navigate('/teacher/dashboard/class schedule',{state:studentId})
  }
  const handleLessonNumber =(e)=>{
  setLessonNumber(e.target.value)
  }
  const handleEdit =(e)=>{
   const {value,name}=e.target
   setEditDatails({...editDatails,[name]:value})
  }
  const handleClose =()=>{
    setPortal(false)
  }
  const handleOpenPortal =()=>{
    setPortal(true)
  }
  const handleEditProfile = async (e) => {
    e.preventDefault();

    if (!studentId || !token) {
        return;
    }

    const url = `https://api.codingscholar.com/UpdateStudentDetails/${studentId}`;

    const splitName = editDatails.name.trim().split(/\s+/);

    const first_name = splitName[0] || "";
    const last_name = splitName.slice(1).join(" ");

    const newData = {};

if (editDatails.email?.trim()) {
    newData.email = editDatails.email.trim();
}

if (editDatails.phone_number?.trim()) {
    newData.phone_number = editDatails.phone_number.trim();
}

if (first_name) {
    newData.first_name = first_name;
}

if (last_name) {
    newData.last_name = last_name;
}

if (editDatails.password?.trim()) {
    newData.password = editDatails.password;
}

    console.log(newData);

    try {
        const res = await axios.patch(
            url,
            newData,
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
            }
        );

        console.log(res.data);
        const data=res.data
        setPortal(false)
        if(data.message='Student updated successfully'){
          alert(data.message)

        }
    } catch (error) {
        console.log(error.response?.data || error.message);
    }
};
  useEffect(()=>{
  getToken()
  },[])
  return (
    <div className='StudentWrapper'>
        <div className='studentDetailsWrapper'>
           <div className='studentDetailsImgWrapper'>
           <img src={pic}/>
           </div>
           {student? <div>
                <p>{student.user.first_name} {student.user.last_name}</p>
                <p>Recent fee Paid:<span>{student.paymentMade}</span></p>
                <p>Total fees :<span>{student.TotalpaymentMade}</span></p>
                <button onClick={handleOpenPortal}>Edit Details</button>
                  {openPortal && <Portal>
                  <div className='editWrapper'>
                     <div className='editContainer'>

                       <form>
                           <div onClick={handleClose} className='closeEditer'>
                           <div  className='closeEdit'>
                            &times;
                           </div>
                           </div>
                          <input  name='name'  type='text' value={editDatails.name}  onChange={handleEdit} placeholder='Enter Student Name'/><br/>
                          <input name='email'  type='text' value={editDatails.email} onChange={handleEdit} placeholder='Enter Student Email'/><br/>
                          <input name='phone_number'  type='text' value={editDatails.phone_number} onChange={handleEdit} placeholder='Enter Student Phone Number'/><br/>
                          <input name='password'  type='text' value={editDatails.password} onChange={handleEdit} placeholder='Enter Student Password'/><br/>
                          <button onClick={handleEditProfile}>Submit</button>
                       </form>
                     </div>
                  </div>
                </Portal>}
            </div>:<i className="fa fa-spinner spinner" aria-hidden="true"></i>}
        </div>
        <div className="studentDetails">
          <h3>Promote student to next module or class</h3>
           <div className='studentDetailsClassattendance ActivateStudentWrapper'>
              <input onChange={handlePromoteValue}  value={promoteValues.promoteclass} name='promoteclass' type='text' placeholder='Enter grade'/>
              <input onChange={handlePromoteValue} value={promoteValues.promotemodule} name='promotemodule' type='text' placeholder="Enter module"/>
              <input onChange={handlePromoteValue} value={promoteValues.promoteclassType} name='promoteclassType' type='text' placeholder="Enter class types coding/math"/>
              <input onChange={handlePromoteValue} value={promoteValues.lessonNumber} name='lessonNumber' type='text' placeholder="Enter lesson number"/>
           </div>
           <div className='StdBtnWrapper'>
              <button onClick={handlePromote}>Promote</button>
           </div>
        </div>
        <div className="studentDetails">
          <h3>Update student account</h3>
           <div className='studentDetailsClassattendance ActivateStudentWrapper'>
            <p>Enter Amount Paid</p>
            <p>Activate Student Class</p>
            <input onChange={handleFees} name='amount' type='text' placeholder='Amount'/>
            <button onClick={handleActivate}>Activate</button>
            <input onChange={handleFees} name='amountPerClass' type='text' placeholder='Amount Per Class'/>
            {/* <input type='time'/> */}
           </div>
        </div>
        <div className="studentDetails">
          <h3>class management</h3>
           <div className='studentDetailsClassattendance ActivateStudentWrapper'>
              <p>Place student into class</p>
              <p>allocate teacher to student</p>
              <input value={classManagement.grade} name='grade' onChange={handleClassManagementInput} type='text' placeholder='Grade'/>
              <input value={classManagement.module} name='module' onChange={handleClassManagementInput} type='text' placeholder='Module'/>
              <input value={classManagement.teacher} name='teacher' onChange={handleClassManagementInput} type='text' placeholder='Teacher'/>
           </div>
           <div className='StdBtnWrapper'>
              <button onClick={handleAddStudentToClass}>submit</button>
           </div>
        </div>
        {/* <div className="studentDetails">
          <h3>lesson attendance</h3>
           <div className='studentDetailsClassattendance'>
           <input  value={classLesson.first_day} onChange={handleLessonAttendance} name='first_day' type='text' placeholder='Enter first day of the class'/>
            <input value={classLesson.second_day} onChange={handleLessonAttendance} name='second_day' type='text' placeholder='Enter second day of the class'/>
            <input value={classLesson.first_time} onChange={handleLessonAttendance} name='first_time' type='time'/>
            <input value={classLesson.second_time} onChange={handleLessonAttendance} name='second_time' type='time'/>
           </div>
           <div className='StdBtnWrapper'>
              <button onClick={handleSubmitLessonAttendance}>submit</button>
            </div>
        </div> */}
        {/* <div className="studentDetails">
        <h3>lesson attendance</h3>
       <div className='dayspickedWrapper'>
       {daysOfWeek.map(day => (
        <div className='dayspicked' key={day}>
          <label>{day}</label><br/>
          <input
            type="time"
            value={selectedTimes[day] || ""}
            onChange={e => handleTimeChange(day, e.target.value)}
          />
        </div>
      ))}
        <div className='lessonNumberWrapper'>
        <label>Lesson Number </label>
        <input value={lessonNumber} name='lessonNumber' onChange={handleLessonNumber} type='text' placeholder='Enter Lesson Number'/>
        </div>
       </div>
        <div className='StdBtnWrapper'>
              <button onClick={handleSubmitLessonAttendance}>submit</button>
        </div>
        </div> */}
        <ScheduleClasses studentId={studentId}/>
        <div className="studentDetails">
          <h3>Special Classes</h3>
           <div className='SpecialClassesWrapper'>
             <div className='SpecialClasses' onClick={handleToMath}>math</div>
             <div className='SpecialClasses' onClick={handleToClassGroup}>class group</div>
             <div className='SpecialClasses' onClick={handleTocert}>certificate</div>
             <div className='SpecialClasses' onClick={handleToAllClasses}>All classes</div>
             {/* <div className='SpecialClasses' onClick={handleToScheduleClasses}>schedule classes</div> */}
           </div>
        </div>
    </div>
  )
}
