CREATE TABLE Customer (
  customer_id INT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(100) UNIQUE NOT NULL,
  address TEXT,
  id_proof VARCHAR(100)
);

CREATE TABLE Room (
  room_id INT PRIMARY KEY,
  room_number VARCHAR(20) UNIQUE NOT NULL,
  room_type VARCHAR(20) NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Available'
);

CREATE TABLE Booking (
  booking_id INT PRIMARY KEY,
  customer_id INT NOT NULL,
  room_id INT NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  status VARCHAR(20) NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES Customer(customer_id),
  FOREIGN KEY (room_id) REFERENCES Room(room_id)
);

CREATE TABLE Payment (
  payment_id INT PRIMARY KEY,
  booking_id INT UNIQUE NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  payment_status VARCHAR(20) NOT NULL,
  payment_date DATE,
  FOREIGN KEY (booking_id) REFERENCES Booking(booking_id)
);
